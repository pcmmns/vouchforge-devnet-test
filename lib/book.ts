import { z } from 'zod'
import { valid } from './feeds'
import type { Dispatch, SetStateAction } from 'react'
const text = z.string().max(500),
  address = z.string().refine(valid),
  id = z.string().min(1).max(80),
  at = z.number().int().nonnegative()
const watched = z.object({
  id,
  owner: address,
  mint: address,
  label: text,
  threshold: z.number().finite().nonnegative(),
  at: at.optional(),
  sol: z.number().nullable().optional(),
  balance: z.number().nullable().optional(),
  raw: text.nullable().optional(),
  decimals: z.number().nullable().optional(),
  slot: z.number().nullable().optional(),
})
const alert = z.object({ id, owner: address, mint: address, text, at, read: z.boolean() })
const draft = z.object({
  id,
  at,
  name: text,
  symbol: text,
  uri: text,
  site: text,
  description: text,
  supply: text,
  decimals: text,
  sale: text,
  team: text,
  treasury: text,
  liquidity: text,
  cap: text,
  launch: text,
  wallet: text,
  treasuryWallet: text,
  lpWallet: text,
  bond: text,
  terms: text,
  vesting: text,
  lock: text,
  controls: text,
  loan: text,
  fees: text,
  funding: text,
  classic: z.boolean(),
})
const commitment = z.object({
  id,
  at,
  mint: address,
  goal: text,
  due: text,
  owner: address,
  evidence: text,
  state: z.enum(['Proposed', 'Evidence submitted', 'Disputed', 'Withdrawn']),
  previous: text,
  digest: text,
})
const receipt = z.object({
  at,
  mint: address,
  signature: text,
  kind: text,
  confirmed: z.boolean(),
  digest: text,
  owner: address,
  stream: text,
})
const saved = z.object({ mint: address, symbol: text, at })
export const bookSchema = z.object({
  watches: z.array(watched).max(12),
  alerts: z.array(alert).max(100),
  stars: z.array(saved).max(40),
  recent: z.array(saved).max(10),
  drafts: z.array(draft).max(20),
  commits: z.array(commitment).max(100),
  receipts: z.array(receipt).max(50),
  profile: z.object({ name: text, website: text, wallet: text, bio: text }),
})
export const initial: Book = {
  watches: [],
  alerts: [],
  stars: [],
  recent: [],
  drafts: [],
  commits: [],
  receipts: [],
  profile: { name: '', website: '', wallet: '', bio: '' },
}
export type Book = z.infer<typeof bookSchema>
export type SetBook = Dispatch<SetStateAction<Book>>
export type Draft = z.infer<typeof draft>
export type Commitment = z.infer<typeof commitment>
export function validHttps(s: string) {
  try {
    const u = new URL(s)
    return u.protocol === 'https:' && !u.username && !u.password
  } catch {
    return false
  }
}
export function download(name: string, v: unknown, csv = false) {
  const url = URL.createObjectURL(
    new Blob([csv ? String(v) : JSON.stringify(v, null, 2)], {
      type: csv ? 'text/csv' : 'application/json',
    }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
export async function digest(v: object) {
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(v)))
  return [...new Uint8Array(raw)].map((x) => x.toString(16).padStart(2, '0')).join('')
}
export const testMetadataUri = 'https://pcmmns.github.io/vouchforge-devnet-test/test-token.json'
// Both launch screens must hash the same shape, or duplicate prevention misses a repeat.
export const pumpRecord = (name: string, symbol: string, uri: string) => ({
  action: 'Pump.fun devnet create',
  name,
  symbol,
  uri,
})
export function validate(d: Draft) {
  const decimals = Number(d.decimals)
  if (!d.name.trim() || new TextEncoder().encode(d.name).length > 32 || !/^[A-Z0-9]{2,10}$/.test(d.symbol))
    return 'Use a name up to 32 bytes and a ticker with 2–10 letters or digits.'
  if (
    !/^[0-9]$/.test(d.decimals) ||
    !/^\d{1,20}(\.\d{1,9})?$/.test(d.supply) ||
    !(Number(d.supply) > 0) ||
    (d.supply.split('.')[1]?.length || 0) > decimals
  )
    return 'Enter positive supply and 0–9 decimals. Match the precision to supply.'
  if (
    BigInt(d.supply.split('.')[0] + (d.supply.split('.')[1] || '').padEnd(decimals, '0')) >
    BigInt('18446744073709551615')
  )
    return 'Supply exceeds the mint limit at this precision.'
  if ([d.site, d.uri].some((x) => x && !validHttps(x))) return 'Use HTTPS for the website and metadata.'
  if ([d.wallet, d.treasuryWallet, d.lpWallet].some((x) => x && !valid(x)))
    return 'Check all supplied public addresses.'
  if (
    [d.sale, d.team, d.treasury, d.liquidity, d.cap].some((x) => !/^\d{1,3}(\.\d{1,4})?$/.test(x)) ||
    [d.sale, d.team, d.treasury, d.liquidity].reduce((s, x) => s + Math.round(Number(x) * 10000), 0) !==
      1000000
  )
    return 'Enter nonnegative percentages with up to four decimal places. The four allocations must total 100%.'
  if (+d.cap > +d.sale) return 'The initial wallet cap exceeds the sale allocation.'
  if (d.bond && !/^\d{1,12}(\.\d{1,9})?$/.test(d.bond))
    return 'Use a nonnegative SOL amount for the proposed bond.'
  if (+d.bond > 0 && !d.terms.trim()) return 'Explain the release, breach and dispute terms for the bond.'
  return ''
}
