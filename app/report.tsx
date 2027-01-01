'use client'
import { useState } from 'react'
import {
  ShieldCheck,
  ChartPie,
  CircleCheck,
  CircleHelp,
  TriangleAlert,
  ShieldAlert,
  Info,
  ChevronDown,
  Copy,
  Check,
  Users,
  Activity,
  Blocks,
  ExternalLink,
  Coins,
  LockKeyhole,
  Wallet,
  Droplets,
  CircleDollarSign,
  ChartNoAxesColumnIncreasing,
  BookOpenCheck,
  WalletCards,
} from 'lucide-react'
import { PACT, labels, urls, type Bundle, type Data } from '../lib/feeds'
import { trades, owners } from '../lib/baseline'
import { type Report, type Holder, type Check as Rule, short, pct, number, money } from '../lib/report'
import { feeds } from '../lib/client'

export function CopyButton({ value, what = 'address' }: { value: string; what?: string }) {
  const [done, set] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      set(true)
      setTimeout(() => set(false), 1600)
    } catch {
      window.prompt('Copy ' + what, value)
    }
  }
  return (
    <button
      className="icon tiny"
      title={done ? 'Copied' : 'Copy ' + what}
      aria-label={'Copy ' + what}
      onClick={copy}
    >
      {done ? <Check size={15} /> : <Copy size={15} />}
    </button>
  )
}
export function CopyableRecord({ title, what, value }: { title: string; what: string; value: object }) {
  const text = JSON.stringify(value, null, 2)
  return (
    <details className="recordJson">
      <summary>{title}</summary>
      <p className="fine">Copy the text below or select it to save it elsewhere.</p>
      <span className="inline">
        Copy {what} <CopyButton value={text} what={what} />
      </span>
      <pre>{text}</pre>
    </details>
  )
}
export function Link({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a target="_blank" rel="noopener noreferrer" href={href}>
      {children}
      <ExternalLink size={13} />
    </a>
  )
}
function Account({ id }: { id: string }) {
  return (
    <span className="inline mono" title={id}>
      <Link href={'https://solscan.io/account/' + id}>{short(id)}</Link>
      <CopyButton value={id} />
    </span>
  )
}
export function Avatar({ mint, symbol }: { mint: string; symbol?: string }) {
  return (
    <div className={'avatar ' + (mint === PACT ? 'pact' : '')} aria-hidden>
      {mint === PACT ? (
        <img width="38" height="38" alt="" src="./vouchforge.svg" />
      ) : (
        (symbol || mint).slice(0, 2).toUpperCase()
      )}
    </div>
  )
}
const hues = ['#217565', '#e0a13d', '#7584c4', '#68b8ad', '#d97451', '#b9c4cc']
const marks = { good: CircleCheck, warn: TriangleAlert, bad: ShieldAlert, unknown: CircleHelp, info: Info }
export function CheckItem({ rule: r }: { rule: Rule }) {
  const Icon = marks[r.tone]
  return (
    <details className="check">
      <summary>
        <Icon className={r.tone} size={18} />
        <span>{r.label}</span>
        <span className={'flag ' + r.tone}>{r.value}</span>
        <ChevronDown size={15} />
      </summary>
      <p>{r.detail}</p>
    </details>
  )
}
export function Metrics({ r, archive }: { r: Report; archive: boolean }) {
  const change = r.stats['24h']?.change
  const data = [
    { icon: CircleDollarSign, title: 'Price', val: money(r.price), sub: r.priceSource },
    { icon: ChartNoAxesColumnIncreasing, title: 'Market cap', val: money(r.cap), sub: r.capSource },
    {
      icon: Activity,
      title: archive ? 'Launch volume' : '24h volume',
      val: money(r.stats['24h']?.volume),
      sub: r.statSource['24h'],
    },
    {
      icon: Droplets,
      title: r.reserve ? 'Curve estimate' : 'Liquidity',
      val: money(r.liquidity),
      sub: r.reserve
        ? r.liquidity == null
          ? 'Depth unknown'
          : r.liquiditySource + ' · Liquidity'
        : r.liquiditySource,
    },
    {
      icon: Users,
      title: r.reserve && r.complete ? 'Outside holders' : r.reserve ? 'Reported holders' : 'Holders',
      val: number(r.count),
      sub: r.countSource,
    },
  ]
  return (
    <section className="metrics panel">
      {data.map(({ icon: Icon, title, val, sub }, i) => (
        <div key={title} className="metric" title={sub}>
          <span>
            <Icon size={16} />
            {title}
          </span>
          <strong>{val}</strong>
          {i === 0 && change != null ? (
            <small className={change >= 0 ? 'good' : 'bad'}>
              {change > 0 ? '+' : ''}
              {pctSigned(change)} <span>24h</span>
            </small>
          ) : (
            <small>{sub}</small>
          )}
        </div>
      ))}
    </section>
  )
}
function pctSigned(v: number) {
  return v.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 }) + '%'
}
function Empty({ children }: { children: React.ReactNode }) {
  return <p className="empty">{children}</p>
}
function chartItems(r: Report, adjusted: boolean) {
  if (!r.supply && r.holders.length) return []
  const rows = (adjusted ? r.balances : r.holders).slice(0, 5).map((x, i) => ({
    id: x.owner,
    title: x.curve ? 'Pump.fun curve' : x.creator ? 'Creator' : x.label || short(x.owner, 4),
    value: (adjusted ? x.relative : x.pct) ?? 0,
    color: hues[i],
  }))
  const left = 100 - rows.reduce((a, x) => a + x.value, 0)
  if (rows.length && left > 0.00001)
    rows.push({ id: 'other', title: 'Other / unobserved', value: left, color: hues[5] })
  if (!rows.length && r.topPct > 0 && r.topPct <= 100)
    rows.push(
      { id: 'top', title: 'Top holders', value: r.topPct, color: hues[0] },
      { id: 'rest', title: 'Remainder', value: 100 - r.topPct, color: hues[5] },
    )
  return rows
}
export function Distribution({ r, go }: { r: Report; go: (s: string) => void }) {
  const [total, setTotal] = useState(false),
    [hover, setHover] = useState(-1)
  const adjusted = !!r.outside && !total,
    rows = chartItems(r, adjusted)
  let cursor = 0
  const totalOnly = !r.holders.length
  return (
    <article className="panel piece distribution">
      <div className="piecehead">
        <ChartPie />
        <h3>Holder distribution</h3>
        {!!r.outside && (
          <div className="segment">
            <button
              aria-pressed={adjusted}
              onClick={() => {
                setTotal(false)
                setHover(-1)
              }}
            >
              Outside curve
            </button>
            <button
              aria-pressed={!adjusted}
              onClick={() => {
                setTotal(true)
                setHover(-1)
              }}
            >
              Total
            </button>
          </div>
        )}
      </div>
      {rows.length && (!r.holders.length || r.supply) ? (
        <>
          <div className="splitChart">
            <div className="wheel" onMouseLeave={() => setHover(-1)}>
              <svg viewBox="0 0 164 164" role="img" aria-label="Supply allocation by owner">
                <circle cx="82" cy="82" r="66" stroke="#f1f3f5" strokeWidth="22" fill="none" />
                {rows.map((x, i) => {
                  const offset = cursor
                  cursor += x.value
                  return (
                    <circle
                      key={x.id}
                      cx="82"
                      cy="82"
                      r="66"
                      pathLength={100}
                      transform="rotate(-90 82 82)"
                      fill="none"
                      stroke={x.color}
                      strokeWidth={i === hover ? 26 : 22}
                      strokeDasharray={Math.max(0, x.value - Math.min(x.value * 0.12, 0.55)) + ' 100'}
                      strokeDashoffset={-offset}
                      opacity={hover < 0 || i === hover ? 1 : 0.4}
                      onMouseEnter={() => setHover(i)}
                    >
                      <title>{x.title + ' ' + pct(x.value)}</title>
                    </circle>
                  )
                })}
              </svg>
              <div className="wheelText">
                <strong>
                  {hover >= 0 && rows[hover]
                    ? pct(rows[hover].value)
                    : number(adjusted ? r.outside : r.supply)}
                </strong>
                <span>
                  {hover >= 0 && rows[hover] ? rows[hover].title : adjusted ? 'Off curve' : 'Total supply'}
                </span>
              </div>
            </div>
            <div className="legend">
              {rows.map((x, i) => (
                <div key={x.id} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(-1)}>
                  <i style={{ background: x.color }} />
                  <span>{x.title}</span>
                  <b>{pct(x.value)}</b>
                </div>
              ))}
            </div>
          </div>
          <p className="fine chartnote">
            {r.activitySample
              ? 'Recent accounts only. The sample cannot establish the largest holders.'
              : totalOnly
                ? 'Jupiter’s aggregate estimate. The individual accounts were unavailable.'
                : adjusted
                  ? pct((100 * r.reserve) / r.supply!) +
                    ' of supply is in the Pump.fun curve. The chart excludes that inventory.'
                  : 'Percentages use total supply. Pool and custody accounts may be included.'}
          </p>
        </>
      ) : (
        <Empty>
          {r.wrapped
            ? 'Wrapped SOL uses native SOL balances. Mint supply is not a reliable basis for ownership percentages.'
            : r.inconsistent
              ? 'The account balances exceed the reported supply. Percentages are withheld until the sources agree.'
              : 'No reliable owner breakdown returned. Missing accounts do not imply dispersed ownership.'}
        </Empty>
      )}
      <button className="textButton" onClick={() => go('Holders')}>
        <Users size={16} />
        View holder details
      </button>
    </article>
  )
}
function Holders({ r }: { r: Report }) {
  return (
    <article className="panel piece">
      <div className="piecehead">
        <Users />
        <h3>{r.activitySample ? 'Recently active owners' : 'Largest reported owners'}</h3>
      </div>
      {!!r.reserve && !!r.supply && (
        <p className="fine">
          The curve holds {pct((r.reserve * 100) / r.supply!)} of supply. {r.balances.length} other owners
          appear in this sample. Providers may include the curve in the holder count.
        </p>
      )}
      <p className="fine">
        {r.holderSource} ·{' '}
        {r.discovery === 'rug' && 'Addresses from RugCheck. Balances and owners read from Solana. '}
        {r.activitySample && 'Addresses from a recent transaction. This sample is not a ranking. '}
        {r.covered != null
          ? pct(r.covered) + ' of total supply observed'
          : 'Supply coverage unavailable'}.{' '}
        {r.complete
          ? 'Balances reconcile to the entire supply.'
          : 'Only returned accounts are included. Multiple accounts under one owner are combined.'}{' '}
        One person can control several wallets.
      </p>
      {!!r.holders.length ? (
        <div className="table">
          <table>
            <thead>
              <tr>
                <th>Owner</th>
                <th>Type</th>
                <th>Tokens</th>
                <th>Of supply</th>
                {!!r.outside && <th>Outside curve</th>}
              </tr>
            </thead>
            <tbody>
              {r.holders.map((x: Holder) => (
                <tr key={x.owner}>
                  <td>
                    <Account id={x.owner} />
                  </td>
                  <td>{x.curve ? 'Pump.fun curve' : x.creator ? 'Creator' : x.label || 'Unlabeled'}</td>
                  <td>{number(x.amount, false)}</td>
                  <td>{pct(x.pct)}</td>
                  {!!r.outside && <td>{pct(x.relative)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>
          {r.inconsistent
            ? 'The holder and supply sources disagree. Balances withheld.'
            : 'No individual owners returned. Check the explorer for updates.'}
        </Empty>
      )}
      <Link href={urls(r.mint).holders}>Solscan holders</Link>
    </article>
  )
}
function Markets({ r, archive }: { r: Report; archive: boolean }) {
  const [period, setPeriod] = useState('24h')
  const s = r.stats[period] || {},
    n = s.buys != null && s.sells != null ? s.buys + s.sells : null
  return (
    <>
      <article className="panel piece">
        <div className="piecehead">
          <Activity />
          <h3>{archive ? 'Launch trades' : 'Trading activity'}</h3>
          {!archive && (
            <div className="segment">
              {Object.keys(r.stats).map((key) => (
                <button key={key} aria-pressed={key === period} onClick={() => setPeriod(key)}>
                  {key}
                </button>
              ))}
            </div>
          )}
        </div>
        <p className="fine">
          {r.statSource[period]}
          {!archive && ' · Rolling ' + period + ' window'}
        </p>
        <div className="statsrow">
          {[
            ['Volume', money(s.volume)],
            ['Trades', number(n)],
            ['Traders', number(s.traders)],
            ['Price change', s.change != null ? pctSigned(s.change) : '—'],
          ].map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              <b>{v}</b>
            </div>
          ))}
        </div>
        {n > 0 ? (
          <>
            <div className="spread">
              <span className="good">
                {number(s.buys)} buys {s.buyVolume != null && ' · ' + money(s.buyVolume)}
              </span>
              <span className="bad">
                {number(s.sells)} sells {s.sellVolume != null && ' · ' + money(s.sellVolume)}
              </span>
            </div>
            <div className="tradeBar">
              <div style={{ width: (100 * s.buys) / n + '%' }} />
            </div>
          </>
        ) : (
          <p className="fine">
            {n === 0
              ? 'No swaps reported in this period.'
              : 'No buy and sell counts available for this period.'}
          </p>
        )}
      </article>
      {!archive && (
        <article className="panel piece">
          <div className="piecehead">
            <Droplets />
            <h3>Trading pools</h3>
          </div>
          {r.pairs.length ? (
            <>
              <p className="fine">
                {r.pairSource} · Base-token pairs. The first pool is used for pair-level figures.
              </p>
              <div className="table">
                <table>
                  <thead>
                    <tr>
                      <th>Exchange</th>
                      <th>Pool</th>
                      <th>Price</th>
                      <th>Liquidity</th>
                      <th>24h volume</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.pairs.map((x) => (
                      <tr key={x.pair}>
                        <td>
                          {x.dex} / {x.quote}
                        </td>
                        <td>
                          <Link href={'https://dexscreener.com/solana/' + x.pair}>{short(x.pair)}</Link>
                        </td>
                        <td>{money(x.price)}</td>
                        <td>{money(x.liquidity)}</td>
                        <td>{money(x.stats['24h'].volume)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <Empty>No matching indexed base-token pools. This can happen with new mints.</Empty>
          )}
          <Link href={'https://dexscreener.com/solana/' + r.mint}>View DEX Screener</Link>
        </article>
      )}
      {archive && <Ledger />}
    </>
  )
}
export function Ledger() {
  return (
    <article className="panel piece">
      <div className="piecehead">
        <BookOpenCheck />
        <h3>Launch ledger</h3>
      </div>
      <p className="fine">
        December 30, 2026 through slot 487976754. Every swap below links to the transaction. Figures are
        rounded for display.
      </p>
      <div className="table">
        <table>
          <thead>
            <tr>
              <th>Slot</th>
              <th>Wallet</th>
              <th>Side</th>
              <th>Tokens</th>
              <th>Value</th>
            </tr>
          </thead>
          <tbody>
            {trades.map((t) => (
              <tr key={t.slot}>
                <td>
                  <Link href={'https://solscan.io/tx/' + t.tx}>{t.slot}</Link>
                </td>
                <td>{t.k === 'C' ? 'Creator' : short(owners[t.k])}</td>
                <td className={t.qty > 0 ? 'good' : 'bad'}>{t.qty > 0 ? 'Buy' : 'Sell'}</td>
                <td>{number(Math.abs(t.qty), false)}</td>
                <td>{money(t.usd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  )
}
function Fact({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="fact">
      <span>{title}</span>
      <b>{children}</b>
    </div>
  )
}
function Delta({ r }: { r: Report }) {
  const d = r.fromLaunch
  if (d == null) return null
  return (
    <div className="delta">
      <div className="spread">
        <span>Creator balance since launch record</span>
        <b>
          {d > 0 ? '+' : ''}
          {number(d)} tokens
        </b>
      </div>
      <p className="fine">
        Compared with 16,218,672.98 tokens at the December 30 snapshot. A balance change alone cannot
        establish a sale.
      </p>
    </div>
  )
}
function Creator({ r, archive }: { r: Report; archive: boolean }) {
  return (
    <div className="columns">
      <article className="panel piece">
        <div className="piecehead">
          <Wallet />
          <h3>Creator profile</h3>
        </div>
        <Fact title="Reported creator">{r.creator ? <Account id={r.creator} /> : 'Unknown'}</Fact>
        <Fact title="Attribution">{r.creatorSource}</Fact>
        <Fact title="Creator mints reported">{number(r.devMints)}</Fact>
        <Fact title="Balance observed">{number(r.dev?.amount, false)}</Fact>
        <Fact title="Of total supply">{pct(r.creatorPct)}</Fact>
        {!!r.outside && <Fact title="Of tokens off curve">{pct(r.dev?.relative)}</Fact>}
        <Delta r={r} />
        {r.mint === PACT && !archive && (
          <div className="proof">
            <b>Dec 30 · Direct transfer</b>
            <p className="fine">
              The launch wallet sent 2,500,000 tokens to 9z332…1q1Q8 after the snapshot. This transfer alone
              does not identify the recipient or establish a sale.
            </p>
            <Link href="https://solscan.io/tx/2Zu8DPp79XUjQ6JJ7nwyq1Dx7LF3X2H4f1A9rMYFHtUmKsoPmmY7wDjFTakuKtSvD8km2ucmxZazebZC29GGPs8q">
              Inspect transfer
            </Link>
          </div>
        )}
        <p className="fine">
          A creator address can differ from the current fee recipient. A missing creator from a sample does
          not mean they hold zero tokens.
        </p>
      </article>
      <article className="panel piece">
        <div className="piecehead">
          <WalletCards />
          <h3>{r.mint === PACT ? 'Historical project commitments' : 'Disclosure review'}</h3>
        </div>
        {r.mint === PACT ? (
          <>
            <p>
              At launch, the project described funding a transparency platform. Its public demo contained
              sample projects. No funding ledger was available in the reviewed code.
            </p>
            <p className="fine">
              Launch review · December 30, 2026. Subsequent milestones and payments require separate
              evidence.
            </p>
            <div className="linkList">
              <Link href="https://pcmmns.github.io/VouchForge/">VouchForge demo</Link>
              <Link href="https://github.com/pcmmns/VouchForge">Project source</Link>
            </div>
          </>
        ) : (
          <p>
            Review creator transfers, public treasury addresses, vesting schedules and fee destinations.
            Unpublished commitments cannot be checked from a mint alone.
          </p>
        )}
        {archive && (
          <p className="fine">
            The creator made eight purchases for about $29 and no sales in the first 19 swaps.
          </p>
        )}
      </article>
    </div>
  )
}
function Sources({ r, b, archive }: { r: Report; b: Bundle; archive: boolean }) {
  return (
    <article className="panel piece">
      <div className="piecehead">
        <Blocks />
        <h3>{archive ? 'Launch sources' : 'Source coverage'}</h3>
      </div>
      {archive ? (
        <p>
          Historical figures use the first 19 swaps from Solscan through December 30, 2026 at 23:26:39 UTC.
          Price, market cap and creator mint count come from the launch-day Pump.fun listing. The Markets
          tab contains the ledger.
        </p>
      ) : (
        <>
          <div className="table">
            <table>
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Coverage</th>
                  <th>Last attempt</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {feeds.map((key, i) => {
                  const p = b[key]
                  return (
                    <tr key={key}>
                      <td>
                        <Link href={urls(r.mint)[key]}>{labels[key]}</Link>
                      </td>
                      <td>
                        {
                          [
                            'Mint & controls',
                            p?.v?.discovery === 'rug'
                              ? 'Balances · RugCheck addresses'
                              : p?.v?.discovery === 'activity'
                                ? 'Recent account sample'
                                : 'Largest accounts',
                            'Token & trades',
                            'Trading pairs',
                            'Risk & holders',
                            'Market backup',
                          ][i]
                        }
                      </td>
                      <td>{p ? new Date(p.at).toLocaleTimeString() : '—'}</td>
                      <td className={p?.fallbackAt ? 'warn' : p?.v ? 'good' : 'muted'}>
                        {!p
                          ? 'Checking…'
                          : p.fallbackAt
                            ? 'Cached · ' + new Date(p.fallbackAt).toLocaleTimeString()
                            : p.v
                              ? p.v.invalid
                                ? 'No mint'
                                : 'Received'
                              : p.error}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="fine">
            Owner breakdown · {r.holderSource}. Price · {r.priceSource}. Liquidity · {r.liquiditySource}. On
            a bonding curve, liquidity estimates can include virtual reserves and may exceed the amount
            available to sell into.
          </p>
          <p className="fine">
            The six feeds can share providers. Solana account balances and supply are read together at one
            finalized slot when available. Times reflect retrieval. Providers may cache their data or cover
            different markets.{' '}
            {r.updated && 'Jupiter updated ' + new Date(r.updated).toLocaleString() + '. '}
            {r.slot && 'Mint slot ' + r.slot + '. '}
            {r.holderSlot && 'Account slot ' + r.holderSlot + '.'}
          </p>
        </>
      )}
      <div className="linkList">
        <Link href={urls(r.mint).chain}>Solscan</Link>
        <Link href={'https://dexscreener.com/solana/' + r.mint}>DEX Screener</Link>
        {(r.reserve > 0 || r.mint === PACT) && (
          <Link href={'https://pump.fun/coin/' + r.mint}>Pump.fun</Link>
        )}
        <Link href={'https://rugcheck.xyz/tokens/' + r.mint}>RugCheck</Link>
      </div>
      <p className="fine">
        Values prefer parsed mint permissions, then provider flags. Market figures prefer Jupiter, then the
        primary pair, then GeckoTerminal. Any missing field is shown as unknown or a dash.
      </p>
    </article>
  )
}
export function Panels({
  r,
  archive,
  b,
  tab,
  go,
}: {
  r: Report
  archive: boolean
  b: Bundle
  tab: string
  go: (s: string) => void
}) {
  if (tab === 'Holders') return <Holders r={r} />
  if (tab === 'Markets') return <Markets r={r} archive={archive} />
  if (tab === 'Creator') return <Creator r={r} archive={archive} />
  if (tab === 'Sources') return <Sources r={r} b={b} archive={archive} />
  const flags = r.checks.filter((x) => x.tone === 'bad' || x.tone === 'warn').length
  return (
    <>
      <div className="columns">
        <article className="panel piece">
          <div className="piecehead">
            <ShieldCheck />
            <h3>Token checks</h3>
            <small>{flags ? flags + ' to review' : 'Expand for details'}</small>
          </div>
          {r.checks.map((x) => (
            <CheckItem rule={x} key={x.label} />
          ))}
        </article>
        <Distribution r={r} go={go} />
      </div>
      {archive && r.mint === PACT && (
        <article className="panel piece">
          <h3>Historical RugCheck finding</h3>
          <p>
            On December 30, 2026, RugCheck reported a warning about the creator wallet’s past launches. This
            snapshot does not establish what happened on those launches.
          </p>
          <Link href={'https://rugcheck.xyz/tokens/' + r.mint}>Open current report</Link>
        </article>
      )}
      {!!r.risks.length && (
        <article className="panel piece">
          <div className="piecehead">
            <TriangleAlert />
            <h3>RugCheck findings</h3>
          </div>
          <p className="fine">
            {b.rug?.fallbackAt && 'Cached report. '}
            {r.riskCount > r.risks.length &&
              'Showing ' + r.risks.length + ' of ' + r.riskCount + ' findings. '}
            PactCheck has not independently verified these warnings.{' '}
            {r.risks.some((x: Data) => /creator history/i.test(x.name)) &&
              'A wallet history warning concerns prior launches. It does not establish intent or misconduct on this mint. '}
            <Link href={'https://rugcheck.xyz/tokens/' + r.mint}>Open original report</Link>
          </p>
          {r.risks.map((x: Data, i: number) => (
            <CheckItem
              key={i}
              rule={{
                label: x.name,
                value: x.level || 'Review',
                tone: x.level === 'danger' ? 'bad' : 'warn',
                detail: x.detail || 'Review this finding at RugCheck.',
              }}
            />
          ))}
        </article>
      )}
      <div className="columns">
        <article className="panel piece">
          <div className="piecehead">
            <Coins />
            <h3>Token details</h3>
          </div>
          <Fact title="Supply">{number(r.supply, false)}</Fact>
          <Fact title="Program">{r.program}</Fact>
          <Fact title="Decimals">{r.decimals ?? '—'}</Fact>
          <Fact title="Fully diluted value">{money(r.fdv)}</Fact>
          <p className="fine">Supply source · {r.supplySource}</p>
        </article>
        <article className="panel piece">
          <div className="piecehead">
            <LockKeyhole />
            <h3>Creator holdings</h3>
          </div>
          <Fact title="Creator">{r.creator ? <Account id={r.creator} /> : 'Unknown'}</Fact>
          <Fact title="Total supply share">{pct(r.creatorPct)}</Fact>
          {r.outside != null ? (
            <Fact title="Outside curve">{pct(r.dev?.relative)}</Fact>
          ) : (
            <Fact title="Balance in sample">{number(r.dev?.amount)}</Fact>
          )}
          <Delta r={r} />
          <button className="textButton" onClick={() => go('Creator')}>
            <Wallet size={16} />
            View creator profile
          </button>
        </article>
      </div>
    </>
  )
}
