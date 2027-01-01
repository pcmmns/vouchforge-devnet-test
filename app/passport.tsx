import { useCallback, useEffect, useRef, useState } from 'react'
import {
  doneStatement,
  passportPath,
  promiseStatement,
  readPassport,
  statementBytes,
  type Passport as History,
  type Pledge,
} from '../lib/passport'
import { digest } from '../lib/book'
import { checkSigningRelease, loadDevnet } from '../scripts/release'
import { watchSigner } from '../scripts/wallet-readiness'
import type { Preview, Receipt } from '../lib/devnet.mjs'
import { CopyButton, Link } from './report'
import { Address } from './receipts'
import { proofPath } from './proof'

const txLink = (signature: string) =>
  'https://explorer.solana.com/tx/' + encodeURIComponent(signature) + '?cluster=devnet'
const day = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10)
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.')

// "Done" is the creator's own claim, so the wording never says it was verified.
const labels: { [K in Pledge['status']]: [string, string] } = {
  open: ['Open', ''],
  overdue: ['Overdue', 'padBad'],
  done: ['Creator marked done on time', 'padGood'],
  late: ['Creator marked done late', 'padBad'],
}

export function Passport({ wallet }: { wallet: string }) {
  const [record, setRecord] = useState<History>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [reading, setReading] = useState(true)
  const [owner, setOwner] = useState('')
  const [mint, setMint] = useState('')
  const [text, setText] = useState('')
  const [due, setDue] = useState('')
  const [proving, setProving] = useState('')
  const [note, setNote] = useState('')
  const [review, setReview] = useState<{ preview: Preview; statement: string; hash: string }>()
  const [sent, setSent] = useState<Receipt>()
  // Bumped whenever a pending approval must no longer be honoured.
  const revision = useRef(0)

  const load = useCallback(async () => {
    setReading(true)
    setError('')
    try {
      setRecord(await readPassport(wallet))
    } catch (e) {
      setRecord(undefined)
      setError(errorText(e))
    } finally {
      setReading(false)
    }
  }, [wallet])
  useEffect(() => {
    void load()
  }, [load])
  useEffect(() => {
    if (!owner) return
    return watchSigner(() => {
      revision.current++
      setOwner('')
      setReview(undefined)
      setError('Wallet changed or disconnected. Connect again.')
    })
  }, [owner])

  async function run(step: string, action: () => Promise<void>) {
    if (busy) return
    setError('')
    setBusy(step)
    try {
      await action()
    } catch (e) {
      setReview(undefined)
      setError(errorText(e))
    } finally {
      setBusy('')
    }
  }
  const connect = () =>
    run('Connecting…', async () => {
      const connected = await (await loadDevnet()).connectDevnet(checkSigningRelease)
      if (connected !== wallet)
        throw Error('That is a different wallet. Only the creator can add to this record.')
      setOwner(connected)
    })
  function prepare(target: string, statement: string) {
    setSent(undefined)
    if (new TextEncoder().encode(statement).length > statementBytes)
      return setError('Too long. Shorten the text.')
    void run('Preparing…', async () => {
      const started = revision.current
      const kit = await loadDevnet()
      await checkSigningRelease()
      const preview = await kit.buildMemo({ owner, mint: target, commitment: statement })
      const hash = await digest({ action: 'VouchForge passport', mint: target, statement })
      if (revision.current === started) setReview({ preview, statement, hash })
    })
  }
  function approve() {
    if (!review) return
    const started = revision.current
    void run('Check Phantom…', async () => {
      const receipt = await (await loadDevnet()).submitDevnet(review.preview, {
        digest: review.hash,
        guard: checkSigningRelease,
        current: () => revision.current === started,
      })
      setReview(undefined)
      if (receipt.status === 'failed' || receipt.status === 'expired') throw Error(receipt.detail)
      setText('')
      setNote('')
      setProving('')
      setSent(receipt)
    })
  }

  const count = (status: Pledge['status']) => record?.pledges.filter((p) => p.status === status).length ?? 0
  const target = mint || record?.launches[0]?.mint || ''

  return (
    <div className="pad">
      <header className="padHeader">
        <a className="padBrand" href="./" aria-label="VouchForge home">
          <img src="./vouchforge.svg" width="32" height="32" alt="" />
          <span>
            Vouch<b>Forge</b>
          </span>
        </a>
        <span className="padNet">Devnet only</span>
      </header>
      <main className="padMain">
        <h1>Creator passport</h1>
        <p className="padLead">
          Promises this wallet signed on Solana. They can't be edited or deleted.
        </p>
        <Address title="Creator wallet" value={wallet} />
        {reading && (
          <p className="padStatus" role="status">
            Reading the chain…
          </p>
        )}
        {record && (
          <>
            <ul className="padChips" aria-label="Summary">
              <li>{record.pledges.length} promises</li>
              <li>{count('done')} done on time</li>
              <li>{count('late')} done late</li>
              <li>{count('overdue')} overdue</li>
              <li>{record.launches.length} recent launches</li>
            </ul>
            {record.partial && (
              <p className="padError">Too much activity to read it all. Some records may be missing.</p>
            )}
            {!record.pledges.length && <p className="padSmall">No promises found.</p>}
            {record.pledges.map((p) => (
              <section className="padCard" key={p.signature} aria-label="Promise">
                <strong className={labels[p.status][1]}>{labels[p.status][0]}</strong>
                <h3>{p.text}</h3>
                <p className="padSmall">
                  Signed {day(p.made)}. Due {p.due} (UTC). Token {p.mint.slice(0, 4)}…{p.mint.slice(-4)}
                </p>
                {p.done && (
                  <p className="padSmall">
                    Marked done {day(p.done.at)}. Creator's note: {p.done.note}
                  </p>
                )}
                <div className="padRow">
                  <a href={proofPath(p.mint)}>Token proof</a>
                  <Link href={txLink(p.signature)}>Signature</Link>
                  {p.done && <Link href={txLink(p.done.signature)}>Done record</Link>}
                </div>
                {owner && !p.done && !review && (
                  <button className="padText" type="button" onClick={() => setProving(p.id)}>
                    Mark done
                  </button>
                )}
                {owner && proving === p.id && !review && (
                  <form
                    className="padForm"
                    onSubmit={(e) => {
                      e.preventDefault()
                      prepare(p.mint, doneStatement(p.id, note))
                    }}
                  >
                    <label>
                      Where can people check it?
                      <input value={note} required onChange={(e) => setNote(e.target.value)} />
                    </label>
                    <button className="padPrimary" type="submit" disabled={!!busy || !note.trim()}>
                      Review
                    </button>
                  </form>
                )}
              </section>
            ))}
            {record.launches.length > 0 && (
              <section className="padCard" aria-label="Launches">
                <h3>Recent launches</h3>
                <p className="padSmall">From this wallet's latest activity only. Older launches may not show.</p>
                <ul className="padHistory">
                  {record.launches.map((l) => (
                    <li key={l.signature}>
                      <a href={proofPath(l.mint)}>
                        <span>
                          {l.mint.slice(0, 6)}…{l.mint.slice(-4)}
                        </span>
                        <small>{day(l.at)} →</small>
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}

        {review ? (
          <section className="padCard" aria-label="Confirm record">
            <h3>Sign this forever?</h3>
            <p>{review.statement}</p>
            <p className="padSmall">
              It will be public and permanent. Network fee {review.preview.feeLamports / 1e9} test SOL.
            </p>
            <button className="padPrimary" type="button" disabled={!!busy} onClick={approve}>
              Approve in Phantom
            </button>
            <button
              className="padText"
              type="button"
              disabled={!!busy}
              onClick={() => {
                revision.current++
                setReview(undefined)
              }}
            >
              Cancel
            </button>
          </section>
        ) : owner ? (
          <form
            className="padForm"
            onSubmit={(e) => {
              e.preventDefault()
              prepare(target.trim(), promiseStatement(due, text))
            }}
          >
            <h3>New promise</h3>
            <label>
              Token mint
              <input value={target} required spellCheck={false} onChange={(e) => setMint(e.target.value)} />
            </label>
            <label>
              I promise to…
              <input value={text} required maxLength={120} onChange={(e) => setText(e.target.value)} />
            </label>
            <label>
              By (UTC date)
              <input
                type="date"
                value={due}
                required
                min={new Date().toISOString().slice(0, 10)}
                onChange={(e) => setDue(e.target.value)}
              />
            </label>
            <button className="padPrimary" type="submit" disabled={!!busy || !text.trim() || !due}>
              Review promise
            </button>
          </form>
        ) : (
          <button className="padPrimary" type="button" disabled={!!busy} onClick={connect}>
            This is my wallet. Add a promise
          </button>
        )}
        {busy && (
          <p className="padStatus" role="status">
            {busy}
          </p>
        )}
        {sent && (
          <p className="padStatus" role="status">
            {sent.detail} Wait about 30 seconds, then tap Refresh.{' '}
            <Link href={txLink(sent.signature)}>View</Link>
          </p>
        )}
        {error && (
          <p className="padError" role="alert">
            {error}
          </p>
        )}
        <div className="padRow">
          <span className="padSmall">
            Copy passport link{' '}
            <CopyButton value={new URL(passportPath(wallet), window.location.href).href} />
          </span>
          <button className="padText" type="button" disabled={reading} onClick={() => void load()}>
            Refresh
          </button>
        </div>
        <p className="padSmall">
          Not a safety score. "Done" is the creator's own claim, so check it. A creator can also start over
          with a new wallet, which has an empty record.
        </p>
        <a className="padSecondary" href="./">
          Launch your own
        </a>
      </main>
    </div>
  )
}
