// A creator's public record, rebuilt from their own signed devnet transactions.
import { assertDevnet, rpc } from '../devkit/rpc'

const MEMO = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'
const PUMP = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'
const address = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const maxMemos = 25
const maxOther = 10
const signatureLimit = 1000

export const statementBytes = 160
export const passportPath = (wallet: string) => './?creator=' + encodeURIComponent(wallet)
export const promiseStatement = (due: string, text: string) => `Promise by ${due}: ${text.trim()}`
export const doneStatement = (id: string, note: string) => `Done ${id}: ${note.trim()}`

export type Signed = {
  signature: string
  blockTime: number
  transaction: {
    message: {
      accountKeys: { pubkey: string; signer: boolean }[]
      instructions: { programId: string; parsed?: unknown; accounts?: string[] }[]
    }
  }
  meta: { err: unknown; logMessages?: string[] | null } | null
}
export type Pledge = {
  id: string
  signature: string
  mint: string
  text: string
  due: string
  made: number
  status: 'open' | 'overdue' | 'done' | 'late'
  done?: { signature: string; note: string; at: number }
}
export type Passport = {
  launches: { mint: string; signature: string; at: number }[]
  pledges: Pledge[]
  /** True when some records may not have been read. */
  partial: boolean
}

// The last second of the due date, UTC.
function dueEnd(due: string) {
  const start = Date.parse(due + 'T00:00:00Z')
  if (!Number.isFinite(start) || new Date(start).toISOString().slice(0, 10) !== due) return NaN
  return start / 1000 + 86_399
}

function statementOf(data: unknown) {
  if (typeof data !== 'string') return
  try {
    const v = JSON.parse(data)
    if (v?.app === 'VouchForge' && v.cluster === 'devnet' && address.test(v.mint) && typeof v.statement === 'string')
      return { mint: v.mint as string, statement: v.statement as string }
  } catch {
    // Not one of ours.
  }
}

export function buildPassport(wallet: string, txs: Signed[], now: number) {
  const launches: Passport['launches'] = []
  const pledges: Pledge[] = []
  const claims: { id: string; mint: string; note: string; signature: string; at: number }[] = []
  const oldestFirst = [...txs].sort((a, b) => a.blockTime - b.blockTime)
  for (const { signature, blockTime, transaction, meta } of oldestFirst) {
    const { accountKeys, instructions } = transaction.message
    // Anyone can mention a wallet in a transaction. Only count the ones it paid for and signed.
    if (!meta || meta.err || accountKeys[0]?.pubkey !== wallet || !accountKeys[0].signer) continue
    const created = meta.logMessages?.some((l) => /^Program log: Instruction: Create(V2)?$/.test(l))
    for (const ix of instructions) {
      if (ix.programId === PUMP) {
        // A create instruction also has a second signer, the new mint, as its first account.
        const mint = ix.accounts?.[0]
        if (created && mint && mint !== wallet && accountKeys.some((k) => k.signer && k.pubkey === mint))
          launches.unshift({ mint, signature, at: blockTime })
        continue
      }
      const memo = ix.programId === MEMO ? statementOf(ix.parsed) : undefined
      if (!memo) continue
      const made = /^Promise by (\d{4}-\d{2}-\d{2}): (.+)$/.exec(memo.statement)
      if (made) {
        const [, due, text] = made
        const end = dueEnd(due)
        // A deadline that had already passed when signed proves nothing.
        if (!(blockTime <= end)) continue
        pledges.unshift({
          id: signature.slice(0, 20),
          signature,
          mint: memo.mint,
          text,
          due,
          made: blockTime,
          status: now > end ? 'overdue' : 'open',
        })
        continue
      }
      const done = /^Done ([1-9A-HJ-NP-Za-km-z]{20}): (.+)$/.exec(memo.statement)
      if (done) claims.push({ id: done[1], mint: memo.mint, note: done[2], signature, at: blockTime })
    }
  }
  // Matched afterwards, so a promise and its "done" in the same second still pair up.
  for (const claim of claims) {
    const pledge = pledges.find((p) => p.id === claim.id && p.mint === claim.mint && p.made <= claim.at)
    if (!pledge || pledge.done) continue
    pledge.done = { signature: claim.signature, note: claim.note, at: claim.at }
    pledge.status = claim.at <= dueEnd(pledge.due) ? 'done' : 'late'
  }
  return { launches, pledges }
}

type Entry = { signature: string; err: unknown; memo: string | null }

export async function readPassport(wallet: string, call: typeof rpc = rpc): Promise<Passport> {
  if (!address.test(wallet)) throw Error('Use a valid Solana wallet address.')
  if (call === rpc) await assertDevnet()
  const entries = await call<Entry[]>('getSignaturesForAddress', [
    wallet,
    { limit: signatureLimit, commitment: 'confirmed' },
  ])
  const succeeded = entries.filter((e) => !e.err)
  const ours = (e: Entry) => !!e.memo?.includes('"app":"VouchForge"')
  const memos = succeeded.filter(ours)
  const wanted = [...memos.slice(0, maxMemos), ...succeeded.filter((e) => !ours(e)).slice(0, maxOther)]
  const txs: Signed[] = []
  for (let i = 0; i < wanted.length; i += 5) {
    txs.push(
      ...(await Promise.all(
        wanted.slice(i, i + 5).map(async ({ signature }) => {
          const tx = await call<Omit<Signed, 'signature'> | null>('getTransaction', [
            signature,
            { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 0 },
          ])
          // Skipping one could show a kept promise as overdue.
          if (!tx?.blockTime) throw Error('Devnet did not return the full history. Try again shortly.')
          return { ...tx, signature }
        }),
      )),
    )
  }
  return {
    ...buildPassport(wallet, txs, Math.floor(Date.now() / 1000)),
    partial: entries.length >= signatureLimit || memos.length > maxMemos,
  }
}
