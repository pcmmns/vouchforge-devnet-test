'use client'
import { useEffect, useState, useRef } from 'react'
import { loadDevnet, checkSigningRelease } from '../scripts/release'
import { Address } from './receipts'
import { WalletCheck } from './wallet-check'
import { watchSigner } from '../scripts/wallet-readiness'
import type { StreamView } from '../lib/devnet.mjs'
import {
  ArrowRight,
  FileDown,
  FilePlus2,
  KeyRound,
  LockKeyhole,
  Wallet,
  Plus,
  CalendarClock,
  Download,
  FileCheck2,
  History,
  ClipboardList,
  Settings2,
} from 'lucide-react'
import {
  type Book,
  type SetBook,
  type Draft,
  type Commitment,
  digest,
  download,
  validate,
  validHttps,
} from '../lib/book'
import { valid, pactDisclosuresUrl } from '../lib/feeds'
import { short, number, type Report } from '../lib/report'
import { CopyButton, Link } from './report'
import type { Preview } from '../lib/devnet.mjs'
import { vest } from '../lib/schedule'
type Kit = typeof import('../lib/devnet.mjs')
type Props = {
  r: Report
  book: Book
  setBook: SetBook
  notify: (s: string) => void
  nav: (s: string) => void
}
type FieldProps = {
  title: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  kind?: string
  max?: number
  wide?: boolean
}
function Field({ title, value, onChange, placeholder, kind, max = 500, wide }: FieldProps) {
  const props = {
    value,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
    placeholder,
    maxLength: max,
  }
  return (
    <label className={'field ' + (wide ? 'wide' : '')}>
      <span>{title}</span>
      {kind === 'area' ? (
        <textarea {...props} rows={3} />
      ) : (
        <input type={kind || 'text'} {...props} autoComplete="off" spellCheck={false} />
      )}
    </label>
  )
}
const empty: Draft = {
  id: '',
  at: 0,
  name: '',
  symbol: '',
  uri: '',
  site: '',
  description: '',
  supply: '1000000000',
  decimals: '6',
  sale: '65',
  team: '10',
  treasury: '10',
  liquidity: '15',
  cap: '1',
  launch: '',
  wallet: '',
  treasuryWallet: '',
  lpWallet: '',
  bond: '0',
  terms: '',
  vesting: '',
  lock: '',
  controls: '',
  loan: '',
  fees: '',
  funding: '',
  classic: false,
}
const getError = (e: unknown) =>
  e instanceof Error ? e.message : 'Operation failed. Check your connection and try again.'
function Devnet({
  notify,
  label,
  build,
  summary,
  record,
  ownerCheck,
  disabled,
}: {
  book: Book
  setBook: SetBook
  notify: Props['notify']
  label: string
  build: (kit: Kit, owner: string, hash: string) => Promise<Preview>
  summary: string
  record: object
  ownerCheck?: string
  disabled?: string
}) {
  const [owner, setOwner] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [kit, setKit] = useState<Kit>(),
    [review, setReview] = useState<{ preview: Preview; hash: string; key: string }>()
  const key = JSON.stringify(record)
  const current = useRef('')
  const revision = useRef(0)
  const [accepted, accept] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    revision.current++
    current.current = disabled ? '' : key
    accept(false)
    setMessage('')
    setReview(undefined)
    return () => {
      current.current = ''
      revision.current++
    }
  }, [key, disabled])
  useEffect(() => {
    if (!owner) return
    return watchSigner(() => {
      revision.current++
      setOwner('')
      setReview(undefined)
      accept(false)
      setMessage('')
      setError('Wallet changed or disconnected. Reconnect and review a fresh preview.')
    })
  }, [owner])
  useEffect(() => {
    let alive = true
    loadDevnet()
      .then((m) => {
        if (alive) setKit(m as Kit)
      })
      .catch(() => {
        if (alive) setError('Could not load the devnet module. Refresh to retry.')
      })
    return () => {
      alive = false
    }
  }, [])
  const p = review?.key === key ? review.preview : undefined
  async function run(mode: 'connect' | 'preview' | 'sign') {
    if (!kit || busy) return
    const started = revision.current
    const unchanged = () => current.current === key && revision.current === started
    try {
      setError('')
      setBusy(true)
      setReview(undefined)
      if (mode === 'connect') setOwner(await kit.connectDevnet(checkSigningRelease))
      if (mode === 'preview') {
        if (disabled) throw Error(disabled)
        if (ownerCheck && ownerCheck !== owner)
          throw Error('The connected wallet must match the declared signer.')
        await checkSigningRelease()
        const hash = await digest(record),
          preview = await build(kit, owner, hash)
        if (!unchanged()) throw Error('Details changed during simulation. Run the preview again.')
        accept(false)
        setReview({ preview, hash, key })
      }
      if (mode === 'sign' && p && review) {
        if (!accepted || disabled) throw Error('Review the full details before signing.')
        const res = await kit.submitDevnet(p, {
          digest: review.hash,
          guard: checkSigningRelease,
          current: unchanged,
        })
        setMessage(res.detail + ' View devnet receipts below.')
        notify('Devnet · ' + res.status)
      }
    } catch (e) {
      setError(getError(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <article className="panel piece devnet">
        <div className="piecehead">
          <Wallet />
          <h3>{label}</h3>
          <span className="flag info">Devnet only</span>
        </div>
        <p>{summary}</p>
        <p className="fine">
          Use Phantom with a separate test wallet and test SOL. Transactions are public. Never enter a seed
          phrase here.
        </p>
        <p className="fine warn">
          Experimental devnet test site. This Pump launch flow has not received an independent security audit.
        </p>
        <WalletCheck />
        {owner && (
          <div className="fact">
            <span>Signer</span>
            <b className="mono">
              {owner} <CopyButton value={owner} />
            </b>
          </div>
        )}
        {disabled && <p className="fine warn">{disabled}</p>}
        {p && review && (
          <div className="confirm">
            <b>Check before signing</b>
            <div className="fact">
              <span>Mint</span>
              <b className="mono">
                {p.mint} <CopyButton value={p.mint} />
              </b>
            </div>
            {p.stream && (
              <div className="fact">
                <span>Stream</span>
                <b className="mono">
                  {p.stream} <CopyButton value={p.stream} />
                </b>
              </div>
            )}
            <Address title="Program" value={p.program} />
            {p.recipient && (
              <Address title={p.kind === 'launch' ? 'Initial owner' : 'Beneficiary'} value={p.recipient} />
            )}
            {p.amount && (
              <div className="fact">
                <span>
                  {p.kind === 'launch'
                    ? 'Issued to signer'
                    : p.kind === 'pump'
                      ? 'Total token supply'
                    : p.kind === 'claim'
                      ? 'Claim credit'
                      : 'Principal'}
                </span>
                <b>{p.amount} tokens</b>
              </div>
            )}
            {p.kind === 'launch' && (
              <p className="fine warn">
                Mint and freeze authority will be permanently disabled. All supply goes to the signer. No
                allocations or locks are funded.
              </p>
            )}
            {p.kind === 'pump' && p.tokenMetadata && (
              <>
                <div className="fact">
                  <span>Pump.fun token</span>
                  <b>{p.tokenMetadata.name} ({p.tokenMetadata.symbol})</b>
                </div>
                <div className="fact">
                  <span>Metadata URI</span>
                  <b className="mono">{p.tokenMetadata.uri}</b>
                </div>
                <p className="fine warn">
                  This creates a Pump token on Solana devnet only, with a fixed supply independent of the
                  supply plan. It uses a temporary mint signer kept only in memory. No mainnet token or real
                  SOL is involved.
                </p>
              </>
            )}
            {p.kind === 'vesting' && (
              <p className="fine warn">
                Funding is irreversible. Verify the beneficiary can use this wallet. The schedule digest
                stays local.
              </p>
            )}
            {p.kind === 'vesting' && p.first && p.end && <Timing first={p.first} end={p.end} />}
            {p.kind === 'claim' && (
              <p className="fine">
                The protocol takes its fee from prepaid escrow as tokens vest. The exact fee may change
                before settlement.
              </p>
            )}
            {p.stream && (
              <p className="fine">
                Streamflow may settle the remaining balance automatically at the end. Check the stream
                before claiming.
              </p>
            )}
            {p.feeTokens != null && (
              <div className="fact">
                <span>{p.kind === 'claim' ? 'Maximum prepaid fee remaining' : 'Stream fee'}</span>
                <b>{p.feeTokens} tokens</b>
              </div>
            )}
            <details className="recordJson">
              <summary>Exact inputs and signer</summary>
              <pre>
                {JSON.stringify({ signer: owner, mint: p.mint, stream: p.stream, record }, null, 2)}
              </pre>
            </details>
            <div className="fact">
              <span>Reviewed SOL debit</span>
              <b>{p.estimatedDebitLamports / 1e9} test SOL</b>
            </div>
            <div className="fact">
              <span>App simulation limit</span>
              <b>{p.limitLamports / 1e9} test SOL</b>
            </div>
            <div className="fact">
              <span>Network fee included</span>
              <b>{p.feeLamports / 1e9} SOL</b>
            </div>
            {p.tokenDebit && (
              <div className="fact">
                <span>Total debit including fees</span>
                <b>{p.tokenDebit}</b>
              </div>
            )}
            <p className="fine">
              Valid through block height {p.lastValidBlockHeight}. Keep the record and its SHA-256 digest
              for comparison.
            </p>
            <button
              className="textButton"
              onClick={() => download('VouchForge_record.json', { record, sha256: review.hash })}
            >
              <Download size={15} />
              Save exact record
            </button>
            <label className="approveLine">
              <input type="checkbox" checked={accepted} onChange={(e) => accept(e.target.checked)} />I
              checked the full addresses, terms and costs on Solana devnet.
            </label>
          </div>
        )}
        {message && <p role="status">{message}</p>}
        {error && (
          <p role="alert" className="bad">
            {error}
          </p>
        )}
        <div className="actions">
          {!owner ? (
            <button className="btn" disabled={!kit || busy} onClick={() => run('connect')}>
              <Wallet size={16} />
              Connect Phantom
            </button>
          ) : (
            <>
              {p ? (
                <button
                  className="btn primary"
                  disabled={busy || !!disabled || !accepted}
                  onClick={() => run('sign')}
                >
                  <KeyRound size={16} />
                  {p.kind === 'pump' ? 'Create on Pump.fun devnet' : 'Sign and submit on devnet'}
                </button>
              ) : (
                <button
                  className="btn primary"
                  disabled={!kit || busy || !!disabled}
                  onClick={() => run('preview')}
                >
                  Simulate transaction <ArrowRight size={16} />
                </button>
              )}
              <button
                className="btn"
                disabled={busy}
                onClick={() => {
                  setReview(undefined)
                  setOwner('')
                  setError('')
                }}
              >
                Clear signer
              </button>
            </>
          )}
          {busy && <span role="status">Working…</span>}
        </div>
      </article>
    </>
  )
}
export function studioDraft(book: Book, seed?: Pick<Draft, 'name' | 'symbol'> & { wallet?: string }): Draft {
  if (!seed && book.drafts.length) return book.drafts[0]
  return { ...empty, wallet: seed?.wallet ?? book.profile.wallet, name: seed?.name || '', symbol: seed?.symbol || '' }
}

export function Studio(props: Props & { seed?: Pick<Draft, 'name' | 'symbol'> & { wallet?: string } }) {
  const { book, setBook, notify, nav } = props
  const [d, setDraft] = useState<Draft>(() => studioDraft(book, props.seed)),
    [step, setStep] = useState(0),
    [err, setErr] = useState('')
  const fields = (
    k: keyof Draft,
    title: string,
    placeholder = '',
    kind = 'text',
    wide = false,
    max = 500,
  ) => (
    <Field
      key={k}
      {...{ title, placeholder, kind, wide, max }}
      value={String(d[k])}
      onChange={(v) => {
        setErr('')
        setDraft({ ...d, [k]: k === 'symbol' ? v.toUpperCase() : v })
      }}
    />
  )
  const allocations = [
    ['sale', 'Public sale'],
    ['team', 'Team'],
    ['treasury', 'Treasury'],
    ['liquidity', 'Liquidity'],
  ] as const
  const total = allocations.reduce((a, [k]) => a + Number(d[k]), 0),
    issue = validate(d)
  function save(draft = d) {
    if (!draft.name.trim()) return setErr('Name your draft to save it.')
    if (!draft.id && book.drafts.length >= 20) return setErr('The workspace holds up to 20 drafts.')
    const x = { ...draft, id: draft.id || crypto.randomUUID(), at: Date.now() }
    setDraft(x)
    setBook((b) => ({ ...b, drafts: [x, ...b.drafts.filter((y) => y.id !== x.id)] }))
    setErr('')
    notify('Draft added to workspace')
  }
  const current = book.drafts.find((x) => x.id === d.id),
    dirty = JSON.stringify(d) !== JSON.stringify(current)
  const record = {
    schema: 'VouchForge/disclosure-v1',
    network: 'devnet',
    status: 'Declared terms only',
    disclosure: d,
  }
  function change(x: Draft) {
    if (dirty && d.name && !confirm('Discard the unsaved edits?')) return
    setDraft(x)
    setStep(0)
    setErr('')
  }
  return (
    <>
      <div className="spread toolbar">
        <select
          aria-label="Saved drafts"
          value={d.id}
          onChange={(e) =>
            change(
              book.drafts.find((x) => x.id === e.target.value) || { ...empty, wallet: book.profile.wallet },
            )
          }
        >
          <option value="">Unsaved draft</option>
          {book.drafts.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} · {new Date(x.at).toLocaleDateString()}
            </option>
          ))}
        </select>
        <div className="actions">
          <button className="btn" onClick={() => change({ ...empty, wallet: book.profile.wallet })}>
            <FilePlus2 size={15} />
            New draft
          </button>
          <button className="btn primary" disabled={!dirty} onClick={() => save()}>
            {dirty ? 'Save draft' : 'Saved'}
          </button>
        </div>
      </div>
      {err && <p className="notice warn">{err}</p>}
      <div className="studioGrid">
        <div className="stack">
          <article className="panel piece">
            <div className="steps">
              {['Token', 'Allocation', 'Disclosures', 'Review'].map((s, i) => (
                <button key={s} aria-pressed={step === i} onClick={() => setStep(i)}>
                  {i + 1}. {s}
                </button>
              ))}
            </div>
            {step === 0 && (
              <div className="formGrid">
                {fields('name', 'Project name', 'Token name', 'text', false, 32)}
                {fields('symbol', 'Ticker', 'Without $', 'text', false, 10)}
                {fields('supply', 'Total supply')}
                {fields('decimals', 'Decimals', '0–9')}
                {fields('description', 'Project purpose', 'What are you building?', 'area', true)}
                {fields('site', 'Project website', 'https://', 'text', true)}
                <label className="field wide">
                  <span>Mint program</span>
                  <select
                    value={d.classic ? 'classic' : 'new'}
                    onChange={(e) => setDraft({ ...d, classic: e.target.value === 'classic', uri: '' })}
                  >
                    <option value="new">Token-2022 · immutable metadata</option>
                    <option value="classic">Classic SPL · name and ticker in memo only</option>
                  </select>
                </label>
                {!d.classic && fields('uri', 'Metadata JSON URL (optional)', 'https://', 'text', true, 180)}
              </div>
            )}
            {step === 1 && (
              <>
                <div className="formGrid">
                  {allocations.map(([k, v]) => fields(k, v + ' %'))}
                  {fields('cap', 'Initial per-address cap %')}
                  {fields('launch', 'Intended launch (UTC)', '', 'datetime-local')}
                  {fields('vesting', 'Team vesting', 'Cliff, schedule and recipient', 'area', true)}
                  {fields(
                    'lock',
                    'Liquidity terms',
                    'Pool, custodian, duration and unlock conditions',
                    'area',
                    true,
                  )}
                </div>
                <p className="fine">
                  The allocation, dates and cap describe a plan. Mint creation delivers the entire supply to
                  the signer. Vesting needs a separate transaction.
                </p>
              </>
            )}
            {step === 2 && (
              <div className="formGrid">
                <div className="field wide">
                  <p>Identify who controls each wallet. Leave unconfirmed details blank.</p>
                  <Link href={pactDisclosuresUrl}>Review the historical token disclosures</Link>
                </div>
                {fields('wallet', 'Creator wallet', 'Public address', 'text', true)}
                {fields('treasuryWallet', 'Treasury wallet', 'Public address', 'text', true)}
                {fields('lpWallet', 'Liquidity wallet', 'Public address', 'text', true)}
                {fields('bond', 'Proposed bond in test SOL')}
                {fields('fees', 'Fee recipients and rates')}
                {fields(
                  'terms',
                  'Bond release and dispute process',
                  'Who verifies performance and how can decisions be challenged?',
                  'area',
                  true,
                )}
                {fields('funding', 'Use of proceeds', 'Budget and milestones', 'area', true)}
                {fields(
                  'loan',
                  'Debts and outside financing',
                  'Amount, collateral, repayment and related parties',
                  'area',
                  true,
                )}
                {fields(
                  'controls',
                  'Admin and treasury controls',
                  'Signers, permissions and governance',
                  'area',
                  true,
                )}
              </div>
            )}
            {step === 3 && (
              <>
                <h2>{d.name || 'Untitled project'}</h2>
                <p className="fine">{d.description || 'Purpose not disclosed'}</p>
                {Object.entries({
                  Creator: d.wallet,
                  Treasury: d.treasuryWallet,
                  'LP wallet': d.lpWallet,
                  Launch: d.launch,
                  Vesting: d.vesting,
                  Liquidity: d.lock,
                  'Per-address cap': d.cap + '%',
                  Fees: d.fees,
                  Bond: d.bond + ' test SOL',
                  Terms: d.terms,
                  Funding: d.funding,
                  Debt: d.loan,
                  Administration: d.controls,
                }).map(([k, v]) => (
                  <div className="fact" key={k}>
                    <span>{k}</span>
                    <b>{v || 'Undisclosed'}</b>
                  </div>
                ))}
                {issue && (
                  <p role="alert" className="bad">
                    {issue}
                  </p>
                )}
                <p className="fine">
                  Disclosure files are unsigned until their exact record hash is included in a confirmed
                  transaction. External website and metadata content may change.
                </p>
                <button
                  className="btn"
                  disabled={!!issue}
                  onClick={async () =>
                    download('VouchForge_' + d.symbol + '.json', { record, sha256: await digest(record) })
                  }
                >
                  <FileDown size={15} />
                  Export disclosure
                </button>
              </>
            )}
            <div className="spread bottom">
              <button className="textButton" disabled={!step} onClick={() => setStep(step - 1)}>
                Back
              </button>
              {step < 3 && (
                <button className="btn primary" onClick={() => setStep(step + 1)}>
                  Continue <ArrowRight size={16} />
                </button>
              )}
            </div>
          </article>
          {step === 3 && (
            <>
              <Devnet
                {...props}
                ownerCheck={d.wallet}
                record={record}
                label="Create test mint"
                summary={
                  'Issue ' +
                  d.supply +
                  ' ' +
                  d.symbol +
                  ' to the signer with no remaining mint or freeze authority. The memo records the disclosure digest. Allocations, caps and bonds are unenforced.'
                }
                disabled={
                  issue ||
                  (!d.wallet
                    ? 'Enter a creator wallet in Disclosures.'
                    : dirty
                      ? 'Save this revision before simulation.'
                      : '')
                }
                build={(kit, owner, hash) =>
                  kit.buildLaunch({
                    owner,
                    name: d.name,
                    symbol: d.symbol,
                    supply: d.supply,
                    decimals: +d.decimals,
                    classic: d.classic,
                    uri: d.uri,
                    commitment: 'VouchForge v1 ' + hash,
                  })
                }
              />
              {!d.uri && (
                <button
                  className="btn"
                  onClick={() =>
                    // Token-2022 is what Pump creates, so the classic choice must not hide the URL.
                    save({
                      ...d,
                      classic: false,
                      uri: 'https://pcmmns.github.io/vouchforge-devnet-test/test-token.json',
                    })
                  }
                >
                  Use test metadata and save
                </button>
              )}
              <Devnet
                {...props}
                ownerCheck={d.wallet}
                record={{ action: 'Pump.fun devnet create', name: d.name, symbol: d.symbol, uri: d.uri }}
                label="Pump.fun devnet launch"
                summary="Create a Pump.fun Token-2022 token on Solana devnet with a fixed supply of 1 billion tokens. Review the metadata and simulated costs; this does not create a mainnet token."
                disabled={
                  issue ||
                  (!d.wallet
                    ? 'Enter a creator wallet in Disclosures.'
                    : dirty
                      ? 'Save this revision before simulation.'
                      : !d.uri
                        ? 'Add a publicly hosted HTTPS metadata URI before testing a Pump launch.'
                        : '')
                }
                build={(kit, owner) =>
                  kit.buildPumpLaunch({
                    owner,
                    name: d.name,
                    symbol: d.symbol,
                    uri: d.uri,
                  })
                }
              />
            </>
          )}
        </div>
        <aside className="stack">
          <article className="panel piece">
            <div className="piecehead">
              <ClipboardList />
              <h3>Supply plan</h3>
            </div>
            <h2>
              {number(Number(d.supply))} {d.symbol}
            </h2>
            <p className="fine">Declared allocations · Unverified</p>
            <div className="allocation">
              {allocations.map(([k]) => (
                <i key={k} style={{ width: Math.max(0, +d[k]) + '%' }} />
              ))}
            </div>
            {allocations.map(([k, v]) => (
              <div className="fact" key={k}>
                <span>{v}</span>
                <b>{d[k]}%</b>
              </div>
            ))}
            <div className="fact">
              <span>Allocated</span>
              <b className={Math.abs(total - 100) < 0.00001 ? 'good' : 'bad'}>{number(total)}%</b>
            </div>
          </article>
          <article className="panel piece">
            <h3>After minting</h3>
            <p className="fine">
              Record the devnet transaction and test vesting before any public release. No sale or
              fundraising is enabled.
            </p>
            <button className="textButton" onClick={() => nav('PactLock')}>
              Plan a lock <ArrowRight size={15} />
            </button>
          </article>
        </aside>
      </div>
    </>
  )
}
const utc = (s: string) => new Date(s + ':00Z').toISOString()
function Timing({ first, end }: { first: string; end: string }) {
  return (
    <>
      {[
        ['First unlock', first],
        ['Final unlock', end],
      ].map(([title, s]) => (
        <div key={title} className="fact">
          <span>{title}</span>
          <b>
            {s.replace('T', ' ').slice(0, 19)} UTC
            <br />
            <small>{new Date(s).toLocaleString()} local</small>
          </b>
        </div>
      ))}
    </>
  )
}
function Claim(props: Props) {
  const [id, write] = useState(''),
    [amount, setAmount] = useState(''),
    [loading, busy] = useState(false)
  const [info, setInfo] = useState<StreamView>(),
    [problem, fail] = useState('')
  const stream = id.trim()
  async function inspect() {
    busy(true)
    fail('')
    setInfo(undefined)
    setAmount('')
    try {
      const kit = await loadDevnet()
      const result = await kit.inspectStream(stream)
      setInfo(result)
      if (result.available !== '0') setAmount(result.available)
    } catch (e) {
      fail(getError(e))
    } finally {
      busy(false)
    }
  }
  return (
    <div className="studioGrid">
      <div className="stack">
        <article className="panel piece">
          <div className="piecehead">
            <LockKeyhole />
            <h3>Find a devnet stream</h3>
          </div>
          <p className="fine">
            Use the stream address from a VouchForge funding receipt. You can check custody and unlocks
            without a wallet.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void inspect()
            }}
          >
            <label className="field">
              <span>Stream ID</span>
              <input
                disabled={loading}
                value={id}
                maxLength={48}
                placeholder="Streamflow devnet address"
                autoComplete="off"
                onChange={(e) => {
                  write(e.target.value)
                  setInfo(undefined)
                  fail('')
                }}
              />
            </label>
            <button className="btn bottom" disabled={!valid(stream) || loading}>
              {loading ? 'Reading devnet…' : info ? 'Refresh stream' : 'Check stream'}
            </button>
          </form>
          {problem && (
            <p className="bad" role="alert">
              {problem}
            </p>
          )}
          {info && (
            <>
              <Address title="Beneficiary" value={info.recipient} />
              <Address title="Mint" value={info.mint} />
              <Address title="Sender" value={info.sender} />
              {info.available !== '0' && (
                <Field title="Tokens to claim" value={amount} onChange={setAmount} />
              )}
              <button
                className="textButton bottom"
                onClick={() => download('VouchForge_stream.json', { network: 'devnet', ...info })}
              >
                <Download size={14} />
                Save stream details
              </button>
            </>
          )}
        </article>
        {info && info.available !== '0' && (
          <Devnet
            {...props}
            ownerCheck={info.recipient}
            disabled={!amount ? 'Enter the amount to withdraw.' : ''}
            label="Claim vested tokens"
            summary="Only the recorded beneficiary can sign. Refresh after finalization to see the remaining amount."
            record={{
              network: 'devnet',
              stream,
              mint: info.mint,
              recipient: info.recipient,
              amount,
              previous: info.withdrawn,
            }}
            build={async (kit, owner) => {
              const q = await kit.buildClaim({ owner, stream, amount })
              if (q.streamInfo?.withdrawn !== info.withdrawn || q.mint !== info.mint)
                throw Error('Stream changed. Check the stream again before previewing.')
              return q
            }}
          />
        )}
      </div>
      <aside className="stack">
        <article className="panel piece">
          <h3>{info?.closed ? 'Fully claimed' : 'Available to claim'}</h3>
          {info ? (
            <>
              <h2>{info.available}</h2>
              <p className="fine">Tokens available at finalized slot {info.slot}</p>
              <div className="fact">
                <span>Original principal</span>
                <b>{info.total}</b>
              </div>
              <div className="fact">
                <span>Claimed</span>
                <b>{info.withdrawn}</b>
              </div>
              <div className="fact">
                <span>Remaining</span>
                <b>{info.remaining}</b>
              </div>
              <Timing first={info.first} end={info.end} />
              <Link href={'https://explorer.solana.com/address/' + stream + '?cluster=devnet'}>
                Stream account
              </Link>
            </>
          ) : (
            <p className="fine">
              Enter a stream ID to see the recipient, principal and finalized balance. Only fixed-rate
              VouchForge devnet streams are supported.
            </p>
          )}
        </article>
        <article className="panel piece">
          <h3>Recover on another device</h3>
          <p className="fine">
            Keep the stream ID and use the original beneficiary wallet. If this app is unavailable, use a
            compatible Streamflow devnet withdrawal client. Never share your recovery phrase.
          </p>
          <Link href="https://github.com/streamflow-finance/js-sdk/tree/master/packages/stream">
            Streamflow client documentation
          </Link>
        </article>
      </aside>
    </div>
  )
}
export function Locks(props: Props) {
  const [mode, setMode] = useState<'vest' | 'claim'>('vest')
  const [input, set] = useState({
      mint: '',
      recipient: '',
      amount: '',
      decimals: '6',
      start: '',
      cliff: '',
      end: '',
    }),
    [asOf, when] = useState('')
  const field = (k: keyof typeof input, title: string, kind = 'text', wide = false) => (
    <Field {...{ title, kind, wide }} value={input[k]} onChange={(v) => set({ ...input, [k]: v })} />
  )
  let err = '',
    plan,
    calc: ReturnType<typeof vest> | undefined
  try {
    if (!input.start || !input.cliff || !input.end)
      throw Error('Enter an amount and three UTC dates to calculate the release schedule.')
    if (!/^[0-9]$/.test(input.decimals)) throw Error('Use 0–9 decimals.')
    plan = {
      amount: input.amount,
      decimals: +input.decimals,
      start: utc(input.start),
      cliff: utc(input.cliff),
      end: utc(input.end),
    }
    calc = vest({ ...plan, now: asOf ? utc(asOf) : undefined })
  } catch (e) {
    err = getError(e)
  }
  const record = {
    network: 'devnet',
    program: 'Streamflow V2',
    mint: input.mint,
    recipient: input.recipient,
    ...plan,
  }
  const problem =
    err ||
    (!valid(input.mint) || !valid(input.recipient)
      ? 'Supply both a devnet mint and a recipient wallet to simulate.'
      : '')
  const switcher = (
    <div className="segment">
      <button aria-pressed={mode === 'vest'} onClick={() => setMode('vest')}>
        Fund vesting
      </button>
      <button aria-pressed={mode === 'claim'} onClick={() => setMode('claim')}>
        Claim tokens
      </button>
    </div>
  )
  if (mode === 'claim')
    return (
      <>
        {switcher}
        <Claim {...props} />
      </>
    )
  return (
    <>
      {switcher}
      <div className="studioGrid">
        <div className="stack">
          <article className="panel piece">
            <div className="piecehead">
              <CalendarClock />
              <h3>Vesting schedule</h3>
            </div>
            <p className="fine">
              Use a devnet mint with fixed supply. All times are UTC. The first installment unlocks one
              period after the cliff.
            </p>
            <div className="formGrid">
              {field('mint', 'Devnet mint', 'text', true)}
              {field('recipient', 'Beneficiary address', 'text', true)}
              {field('amount', 'Tokens to vest')}
              {field('decimals', 'Mint decimals')}
              {field('start', 'Start', 'datetime-local')}
              {field('cliff', 'Cliff', 'datetime-local')}
              {field('end', 'End', 'datetime-local')}
              <Field
                kind="datetime-local"
                title="Calculate as of (blank for now)"
                value={asOf}
                onChange={when}
              />
            </div>
            <button
              className="btn bottom"
              disabled={!calc}
              onClick={() =>
                download('PactLock_schedule.json', {
                  status: 'Unfunded plan',
                  record,
                  calculatedAt: asOf ? utc(asOf) : new Date().toISOString(),
                  calc,
                })
              }
            >
              <Download size={15} />
              Export schedule
            </button>
          </article>
          <Devnet
            {...props}
            disabled={problem}
            record={record}
            label="Fund test vesting"
            summary={
              'Streamflow V2 · ' +
              (input.amount || '0') +
              ' tokens to ' +
              (input.recipient || 'a separate beneficiary') +
              '. Neither party can cancel. Start at least two minutes in the future. Fees are included in the simulation. Use Claim tokens with the stream ID.'
            }
            build={(kit, owner) =>
              kit.buildVesting({ owner, ...plan!, mint: input.mint, recipient: input.recipient })
            }
          />
        </div>
        <aside className="stack">
          <article className="panel piece">
            <div className="piecehead">
              <LockKeyhole />
              <h3>Release preview</h3>
            </div>
            {err || !calc ? (
              <p className="fine">{err}</p>
            ) : (
              <>
                <h2>{calc.vested}</h2>
                <p className="fine">Tokens vested at the selected time</p>
                <div className="tradeBar">
                  <div style={{ width: (100 * Number(calc.vested)) / Number(input.amount) + '%' }} />
                </div>
                {calc.installments === 1 && (
                  <p className="warn">Single payment. Nothing unlocks until the end date.</p>
                )}
                {plan && (
                  <Timing
                    first={new Date(Date.parse(plan.cliff) + calc.periodSeconds * 1000).toISOString()}
                    end={plan.end}
                  />
                )}
                {Object.entries({
                  Remaining: calc.remaining,
                  Installments: calc.installments,
                  'Tokens per release': calc.amountPerPeriod,
                  'Interval (seconds)': calc.periodSeconds,
                  'Next unlock (UTC)': calc.nextUnlock?.replace('T', ' ').slice(0, 19) || 'Complete',
                }).map(([key, v]) => (
                  <div key={key} className="fact">
                    <span>{key}</span>
                    <b>{v}</b>
                  </div>
                ))}
              </>
            )}
          </article>
          <article className="panel piece">
            <h3>What’s locked?</h3>
            <p className="fine">
              A schedule is a calculation. Confirm the stream on the devnet explorer before treating it as
              funded. This tool cannot lock mainnet tokens.
            </p>
            <p className="fine">
              Separate PactLock contract code for time locks and performance bonds is under development. It
              has no live vaults here.
            </p>
          </article>
        </aside>
      </div>
    </>
  )
}
export function Promises(props: Props) {
  const { book, setBook, notify, r } = props
  const blank = {
    mint: r.mint,
    owner: book.profile.wallet,
    goal: '',
    due: '',
    evidence: '',
    state: 'Proposed' as Commitment['state'],
    previous: '',
  }
  const [draft, set] = useState(blank),
    [error, fail] = useState(''),
    [chosen, pick] = useState(''),
    [saving, busy] = useState(false)
  const selected = book.commits.find((x) => x.digest === chosen)
  const field = (k: keyof typeof draft, title: string, kind = 'text', placeholder = '') => (
    <Field
      {...{ title, kind, placeholder }}
      wide
      value={draft[k]}
      onChange={(v) => set({ ...draft, [k]: v })}
    />
  )
  async function add() {
    fail('')
    if (!valid(draft.mint) || !valid(draft.owner))
      return fail('Enter a mint address and a public signer address.')
    if (!draft.goal.trim() || !draft.due) return fail('Enter a specific milestone and due date.')
    if ((draft.evidence || draft.state === 'Evidence submitted') && !validHttps(draft.evidence))
      return fail('Use an HTTPS evidence link.')
    if (book.commits.length >= 100)
      return fail('Export your record history. This workspace has reached 100 entries.')
    busy(true)
    try {
      const base = { id: crypto.randomUUID(), at: Date.now(), ...draft }
      const item = { ...base, digest: await digest(base) }
      setBook((b) => ({ ...b, commits: [item, ...b.commits] }))
      set(blank)
      pick(item.digest)
      notify('Record added · self-reported')
    } catch (e) {
      fail(getError(e))
    } finally {
      busy(false)
    }
  }
  return (
    <>
      <div className="studioGrid">
        <div className="stack">
          <article className="panel piece">
            <div className="piecehead">
              <FileCheck2 />
              <h3>{draft.previous ? 'Append an update' : 'New commitment'}</h3>
            </div>
            <p className="fine">
              Track deliverables, treasury spending, loan repayments and disputes. Records stay in this
              workspace until exported. A linked document still needs independent review.
            </p>
            <div className="formGrid">
              {field('mint', 'Token mint')}
              {field('owner', 'Declared signer', 'text', 'Public wallet address')}
              {field(
                'goal',
                'Measurable milestone',
                'area',
                'Describe what is due, the amount and how to check it.',
              )}
              <Field
                title="Due date (UTC)"
                kind="date"
                value={draft.due}
                onChange={(due) => set({ ...draft, due })}
              />
              <label className="field">
                <span>Claim status</span>
                <select
                  value={draft.state}
                  onChange={(e) => set({ ...draft, state: e.target.value as Commitment['state'] })}
                >
                  {['Proposed', 'Evidence submitted', 'Disputed', 'Withdrawn'].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              {field('evidence', 'Supporting evidence', 'text', 'https://')}
            </div>
            {error && (
              <p role="alert" className="bad">
                {error}
              </p>
            )}
            <div className="actions bottom">
              <button disabled={saving} onClick={add} className="btn primary">
                <Plus size={16} />
                Record milestone
              </button>
              {draft.previous && (
                <button className="btn" onClick={() => set(blank)}>
                  Cancel update
                </button>
              )}
            </div>
          </article>
          {selected && (
            <Devnet
              {...props}
              ownerCheck={selected.owner}
              record={selected}
              label="Sign a devnet declaration"
              summary={
                'Record a digest of ' +
                short(selected.digest, 7) +
                ' in a public memo. This needs a devnet mint. A signature establishes who made the statement. It does not verify performance or creator ownership.'
              }
              build={(kit, owner, hash) =>
                kit.buildMemo({
                  owner,
                  mint: selected.mint,
                  commitment: 'VouchForge declaration v1 ' + hash,
                })
              }
            />
          )}
        </div>
        <aside className="stack">
          <article className="panel piece">
            <div className="piecehead">
              <History />
              <h3>Record history</h3>
              <small>{book.commits.length}</small>
            </div>
            {!book.commits.length && (
              <p className="fine">No commitments recorded. Updates keep a reference to the prior digest.</p>
            )}
            {book.commits.map((x) => (
              <div className="entry" key={x.id}>
                <span className={'flag ' + (x.state === 'Disputed' ? 'warn' : 'info')}>{x.state}</span>
                <p>{x.goal}</p>
                <p className="fine">
                  {short(x.mint)} · Due {x.due}
                </p>
                <p className="fine">Signer {short(x.owner)} · Self-reported</p>
                {x.evidence && validHttps(x.evidence) && (
                  <Link href={x.evidence}>Evidence · {new URL(x.evidence).hostname}</Link>
                )}
                <div className="fact">
                  <span>Digest</span>
                  <span className="mono">
                    {short(x.digest)}
                    <CopyButton value={x.digest} what="digest" />
                  </span>
                </div>
                {x.previous && <p className="fine">Updates {short(x.previous)}</p>}
                <div className="actions">
                  <button
                    className="textButton"
                    onClick={() => {
                      pick(x.digest)
                      set({
                        mint: x.mint,
                        goal: x.goal,
                        owner: x.owner,
                        evidence: x.evidence,
                        due: x.due,
                        previous: x.digest,
                        state: x.state,
                      })
                    }}
                  >
                    Update
                  </button>
                  <button className="textButton" onClick={() => pick(x.digest)}>
                    {chosen === x.digest ? 'Selected' : 'Select to sign'}
                  </button>
                  <button
                    className="icon"
                    title="Export record"
                    onClick={() => download('VouchForge_record.json', x)}
                  >
                    <Download size={15} />
                  </button>
                </div>
              </div>
            ))}
          </article>
        </aside>
      </div>
    </>
  )
}
export function Profile({ book, setBook, notify }: Props) {
  const [p, set] = useState(book.profile)
  return (
    <div className="columns">
      <article className="panel piece">
        <div className="piecehead">
          <Settings2 />
          <h3>Creator details</h3>
        </div>
        <div className="formGrid">
          {Object.entries({
            name: 'Display name',
            website: 'Website (HTTPS)',
            wallet: 'Public wallet',
            bio: 'About the project',
          }).map(([k, title]) => (
            <Field
              key={k}
              wide
              title={title}
              kind={k === 'bio' ? 'area' : 'text'}
              value={p[k as keyof typeof p]}
              onChange={(v) => set({ ...p, [k]: v })}
            />
          ))}
        </div>
        <button
          className="btn primary bottom"
          onClick={() => {
            if ((p.wallet && !valid(p.wallet)) || (p.website && !validHttps(p.website)))
              return notify('Check the wallet and HTTPS website.')
            setBook((b) => ({ ...b, profile: p }))
            notify('Updated workspace profile')
          }}
        >
          Save details
        </button>
      </article>
      <article className="panel piece">
        <h3>Workspace data</h3>
        <p className="fine">
          Profile details prefill new drafts. They don’t establish wallet ownership. This export contains
          your saved mints, profile, watches, alerts, commitments, legacy activity and drafts. Export the
          separate devnet receipt journal from Launch studio or PactLock. Keep this file private.
        </p>
        <button className="btn" onClick={() => download('VouchForge_workspace.json', book)}>
          <FileDown size={15} />
          Export workspace
        </button>
        <div className="fact">
          <span>Drafts</span>
          <b>{book.drafts.length}</b>
        </div>
        <div className="fact">
          <span>Watched wallets</span>
          <b>{book.watches.length}</b>
        </div>
        <div className="fact">
          <span>Records</span>
          <b>{book.commits.length}</b>
        </div>
      </article>
    </div>
  )
}
