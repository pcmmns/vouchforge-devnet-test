'use client'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ArrowDownToLine,
  Bell,
  BookOpen,
  Bookmark,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clipboard,
  FileCheck2,
  FileJson,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  ChartNoAxesCombined,
  LockKeyhole,
  Menu,
  Plus,
  Printer,
  RefreshCw,
  Rocket,
  ScanLine,
  Search,
  Settings,
  ShieldCheck,
  Star,
  TriangleAlert,
  UserRoundCheck,
  X,
  Radio,
  ExternalLink,
  Database,
  Wallet,
} from 'lucide-react'
import { PACT, USDC, valid, urls, type Bundle } from '../lib/feeds'
import { explain, short, pct, number, type Report } from '../lib/report'
import { scan, feeds } from '../lib/client'
import { trades, cutoff } from '../lib/baseline'
import { download } from '../lib/book'
import { Panels, Metrics, CopyButton, Avatar, Link, Ledger, Distribution, CheckItem } from './report'
import { Price } from './price'
import { useBook } from './storage'
import { Watch, Score, useMonitor } from './watch'
import { Studio, Profile, Promises, Locks } from './studio'
import { Receipts } from './receipts'
import { PactDisclosures } from './pact'
import { Launchpad, type TokenIdentity } from './launchpad'
import { Proof } from './proof'
import { Passport } from './passport'

const menus = [
  {
    title: 'Create',
    items: [
      ['Launchpad', LayoutDashboard],
      ['Launch studio', Rocket],
      ['PactLock', LockKeyhole],
      ['Commitments', FileCheck2],
    ],
  },
  {
    title: 'Research',
    items: [
      ['Overview', ChartNoAxesCombined],
      ['PactCheck', ScanLine],
      ['PactScore', UserRoundCheck],
      ['PactWatch', Radio],
    ],
  },
  {
    title: 'Workspace',
    items: [
      ['Saved tokens', Bookmark],
      ['Profile', Settings],
    ],
  },
] as const
const descriptions: Record<string, string> = {
  PactWatch: 'Wallet monitoring and changes in token balances',
  PactScore: 'Creator track record and supporting evidence',
  'Launch studio': 'Prepare a disclosure and test a fixed-supply mint.',
  PactLock: 'Model releases and test an immutable vesting schedule.',
  Commitments: 'A versioned record of claims, updates and supporting documents.',
  Profile: 'Details and data for this workspace.',
  'Saved tokens': 'Return to a saved mint or a recent report.',
  Guide: 'How to read the data and test the creator tools.',
}
const examples = [
  { mint: USDC, symbol: 'USDC' },
  { mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', symbol: 'JUP' },
]
const shorten = (s: string) => short(s, 6)
function Solana() {
  return (
    <svg width="17" height="15" viewBox="0 0 22 18" aria-hidden>
      <path fill="#188e7c" d="M4 0H22L18 4H0Z" />
      <path fill="#387ebe" d="M0 7H18L22 11H4Z" />
      <path fill="#8654d7" d="M4 14H22L18 18H0Z" />
    </svg>
  )
}
function Review({ r, go, nav }: { r: Report; go: (s: string) => void; nav: (s: string) => void }) {
  const flags = r.checks.filter((x) => ['warn', 'bad'].includes(x.tone))
  return (
    <div className="columns dashboard">
      <article className="panel piece">
        <div className="piecehead">
          <ShieldCheck />
          <h3>Token checks</h3>
          <small>{flags.length ? flags.length + ' to review' : 'PactCheck'}</small>
        </div>
        {r.checks.map((x) => (
          <CheckItem key={x.label} rule={x} />
        ))}
        <button className="textButton bottom" onClick={() => go('Checks')}>
          Full report <ArrowRight size={15} />
        </button>
      </article>
      <article className="panel piece">
        <div className="piecehead">
          <Wallet />
          <h3>Creator wallet</h3>
          <small>{r.creatorSource}</small>
        </div>
        <div className="fact">
          <span>Address</span>
          {r.creator ? (
            <span className="inline mono">
              <Link href={'https://solscan.io/account/' + r.creator}>{shorten(r.creator)}</Link>
              <CopyButton value={r.creator} />
            </span>
          ) : (
            <b>Unknown</b>
          )}
        </div>
        <div className="fact">
          <span>Balance in sample</span>
          <b>
            {number(r.dev?.amount)} {r.symbol}
          </b>
        </div>
        <div className="fact">
          <span>Share of supply</span>
          <b>{pct(r.creatorPct)}</b>
        </div>
        {!!r.outside && (
          <div className="fact">
            <span>Share outside curve</span>
            <b className={(r.dev?.relative || 0) >= 20 ? 'warn' : ''}>{pct(r.dev?.relative)}</b>
          </div>
        )}
        <div className="fact">
          <span>Reported mints</span>
          <b>{number(r.devMints)}</b>
        </div>
        {r.fromLaunch != null && (
          <p className="fine">
            Change since launch record · {number(r.fromLaunch, false)} tokens. A balance change alone cannot
            establish a sale.
          </p>
        )}
        <div className="actions bottom">
          <button className="textButton" onClick={() => nav('PactScore')}>
            Creator history <ArrowRight size={15} />
          </button>
          {r.mint === PACT && (
            <button className="textButton" onClick={() => go('Disclosures')}>
              Token disclosures <ArrowRight size={15} />
            </button>
          )}
          <button className="btn" onClick={() => nav('PactWatch')}>
            <Bell size={15} />
            Watch wallet
          </button>
        </div>
      </article>
    </div>
  )
}
function Guide() {
  return (
    <div className="columns">
      <article className="panel piece">
        <div className="piecehead">
          <Search />
          <h3>Research a token</h3>
        </div>
        <p>
          Paste a Solana mainnet mint at the top. Press Enter to request a report. The Sources tab shows
          retrieval times and coverage. Provider caches, outages and network limits can delay results.
        </p>
        <h3>How is a launch snapshot measured?</h3>
        <p>
          The launch view uses 19 Solscan swaps up to slot 487976754. Chart points show each trade’s
          approximate dollar value divided by its token quantity. The horizontal axis counts swaps. Switch
          to a timed range for pool candles.
        </p>
        <p>
          The outside-curve chart removes identified Pump.fun inventory from the denominator. Other accounts
          can include exchanges and other programs. Balances do not identify individuals.
        </p>
        <p className="fine">
          Third-party findings can be wrong or incomplete. PactScore is a checklist. It cannot establish a
          token’s safety or likely return.
        </p>
        <div className="linkList">
          <Link href="https://github.com/pcmmns/VouchForge">Original project</Link>
        </div>
      </article>
      <article className="panel piece">
        <div className="piecehead">
          <BookOpen />
          <h3>Build and verify</h3>
        </div>
        <p>
          Save a draft in Launch studio and export the disclosure. The test flow simulates an unsigned
          transaction first. Read the debit, mint, and statement before choosing to sign. Confirm receipts
          in the Solana explorer.
        </p>
        <p>
          Use only a separate devnet wallet. The mainnet scanner is read-only. A devnet mint won’t appear in
          a mainnet report.
        </p>
        <h3>Where data goes</h3>
        <p>
          Reports send public addresses to data providers. PactWatch refreshes once per minute while
          visible. It records changes between samples and can miss activity in between.
        </p>
        <p>
          If the sidebar says “Workspace synced”, drafts and watches are saved to your account. Device
          storage is local to that browser. Back up records in Profile. Keep private keys, seed phrases and
          personal information out of the workspace.
        </p>
        <Link href="https://solana.com/docs/references/clusters">Solana networks</Link>
      </article>
    </div>
  )
}
const paths = new Map([
  ['studio', 'Launch studio'],
  ['vesting', 'PactLock'],
  ['commitments', 'Commitments'],
  ['guide', 'Guide'],
  ['workspace', 'Profile'],
  ['research', 'Overview'],
])

export function entryView(search: string) {
  const params = new URLSearchParams(search)
  const proof = params.get('proof')
  if (proof) return { view: 'Proof', proof: proof.slice(0, 80) }
  const creator = params.get('creator')
  if (creator) return { view: 'Passport', creator: creator.slice(0, 80) }
  const mint = params.get('mint')
  if (mint) {
    const display = mint.slice(0, 80)
    if (!valid(mint)) return { view: 'Overview', invalid: display }
    const disclosures = mint === PACT && params.get('report') === 'disclosures'
    return { view: disclosures ? 'PactCheck' : 'Overview', mint, disclosures }
  }
  return { view: paths.get(params.get('view') || '') || 'Launchpad' }
}

export default function Page() {
  const { book, setBook, status, ready } = useBook()
  const [launchSeed, setLaunchSeed] = useState<TokenIdentity>()
  const [proof, setProof] = useState('')
  const [creator, setCreator] = useState('')
  const [view, setView] = useState('Launchpad'),
    [tab, setTab] = useState('Checks'),
    [m, mint] = useState(USDC),
    [b, setB] = useState<Bundle>({}),
    [refresh, update] = useState(0),
    [loaded, start] = useState(false),
    [pending, busy] = useState(true),
    [historic, record] = useState(false),
    [at, stamp] = useState(0)
  const [search, write] = useState(''),
    [err, fail] = useState(''),
    [suggest, suggesting] = useState(false),
    [menu, toggle] = useState(false),
    [exp, showExport] = useState(false),
    [msg, say] = useState(''),
    [auto, repeat] = useState(false)
  const input = useRef<HTMLInputElement>(null),
    timer = useRef<number | undefined>(undefined)
  const live = explain(m, b),
    archive = m === PACT && (historic || (!live.available && !live.invalid)),
    r = archive ? explain(m, {}, true) : live
  const isScan = view === 'PactCheck' || view === 'Overview',
    starred = book.stars.some((x) => x.mint === m),
    unread = book.alerts.filter((x) => !x.read).length
  const needsReport = isScan || view === 'PactWatch' || view === 'PactScore'
  useMonitor(book, setBook, ready)
  const ok = Object.values(b).filter((p) => p.v && !p.v.invalid && !p.fallbackAt).length
  function notify(s: string) {
    say(s)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => say(''), 3900)
  }
  function nav(s: string) {
    setView(s)
    toggle(false)
    showExport(false)
    suggesting(false)
    window.scrollTo({ top: 0 })
    if (s === 'PactCheck') setTab('Checks')
    if (s !== 'Launch studio') setLaunchSeed(undefined)
    const url = new URL(location.href)
    url.searchParams.delete('report')
    url.searchParams.delete('view')
    if (s !== 'Overview' && s !== 'PactCheck') url.searchParams.delete('mint')
    if ((s === 'Overview' || s === 'PactCheck') && !err) url.searchParams.set('mint', m)
    const path = [...paths].find(([, v]) => v === s)
    if (path && !url.searchParams.has('mint')) url.searchParams.set('view', path[0])
    if (s === 'Launchpad') {
      write('')
      fail('')
    }
    if (view === 'Launchpad' && s !== view) window.history.pushState(null, '', url)
    else window.history.replaceState(null, '', url)
  }
  function go(s: string) {
    nav('PactCheck')
    setTab(s)
    if (s === 'Disclosures' && m === PACT) {
      const url = new URL(location.href)
      url.searchParams.set('mint', PACT)
      url.searchParams.set('report', 'disclosures')
      window.history.replaceState(null, '', url)
    }
  }
  function openMint(v: string) {
    const id = v.trim()
    if (!valid(id)) {
      fail('Enter a valid 32-byte Solana mint address.')
      suggesting(true)
      input.current?.focus()
      return
    }
    write('')
    fail('')
    suggesting(false)
    nav('Overview')
    record(false)
    busy(true)
    if (m !== id) {
      mint(id)
      setB({})
      stamp(0)
    }
    update((x) => x + 1)
    const url = new URL(location.href)
    url.searchParams.set('mint', id)
    window.history.replaceState(null, '', url)
  }
  useEffect(() => {
    function restore() {
      const route = entryView(location.search)
      setLaunchSeed(undefined)
      setView(route.view)
      setProof(route.proof || '')
      setCreator(route.creator || '')
      toggle(false)
      showExport(false)
      setTab(route.disclosures ? 'Disclosures' : 'Checks')
      mint(route.mint || USDC)
      setB({})
      stamp(0)
      busy(true)
      record(false)
      write(route.invalid || '')
      fail(route.invalid ? 'Invalid mint in URL. Showing the USDC example.' : '')
      suggesting(!!route.invalid)
      update((x) => x + 1)
    }
    restore()
    start(true)
    window.addEventListener('popstate', restore)
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        suggesting(false)
        toggle(false)
        showExport(false)
        input.current?.blur()
      }
      if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) {
        e.preventDefault()
        input.current?.focus()
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      window.removeEventListener('popstate', restore)
    }
  }, [])
  useEffect(() => {
    if (!loaded || !needsReport) return
    let active = true
    busy(true)
    scan(m, (x) => {
      if (active) setB((previous) => (Object.keys(previous).length === feeds.length ? previous : x))
    }).then((res) => {
      if (active) {
        setB(res)
        stamp(Date.now())
        busy(false)
      }
    })
    return () => {
      active = false
    }
  }, [m, refresh, loaded, needsReport])
  useEffect(() => {
    if (auto && isScan && !historic && !pending) {
      const id = window.setInterval(() => {
        if (!document.hidden) update((x) => x + 1)
      }, 60000)
      return () => window.clearInterval(id)
    }
  }, [auto, isScan, historic, pending])
  useEffect(() => {
    if (ready && !pending && live.available && !live.invalid && at)
      setBook((prev) => ({
        ...prev,
        recent: [
          { mint: m, symbol: live.symbol || short(m), at },
          ...prev.recent.filter((x) => x.mint !== m),
        ].slice(0, 10),
      }))
  }, [m, ready, pending, at, live.symbol, live.available, live.invalid, setBook])
  function star() {
    if (!ready) return
    if (!starred && book.stars.length >= 40) return notify('Remove a saved token before adding another.')
    setBook((prev) => ({
      ...prev,
      stars: starred
        ? prev.stars.filter((x) => x.mint !== m)
        : [{ mint: m, symbol: r.symbol || short(m), at: Date.now() }, ...prev.stars],
    }))
    notify(starred ? 'Removed from saved tokens' : 'Token saved')
  }
  function exportFile(t: string) {
    showExport(false)
    if (t === 'json')
      download(m + '.json', {
        mint: m,
        mode: archive ? 'launch archive' : 'provider report',
        retrieved: archive ? cutoff : at,
        report: r,
        ...(archive ? { trades } : { responses: b }),
        independentReviewRequired: true,
      })
    if (t === 'csv')
      download(
        m + '_owners.csv',
        [
          'address,category,amount,percent_total,percent_outside_curve',
          ...r.holders.map((v) =>
            [
              v.owner,
              v.curve ? 'curve' : v.creator ? 'creator' : 'other',
              v.amount,
              v.pct,
              v.relative,
            ].join(','),
          ),
        ].join('\r\n'),
        true,
      )
    if (t === 'print') setTimeout(() => window.print(), 60)
  }
  if (view === 'Proof') return <Proof mint={proof} />
  if (view === 'Passport') return <Passport wallet={creator} />
  if (view === 'Launchpad')    return (
      <Launchpad
        nav={nav}
        drafts={book.drafts}
        start={(token) => {
          setLaunchSeed(token)
          nav('Launch studio')
        }}
      />
    )
  const props = { r, b, archive, book, setBook, openMint, nav, notify }
  const missingReport = !archive && !pending && !b.rug?.v?.risksAvailable
  const flags = r.checks.filter((x) => x.tone === 'bad' || x.tone === 'warn')
  const isDev = ['Launch studio', 'PactLock', 'Commitments'].includes(view)
  return (
    <div
      className={isDev ? 'shell dev' : 'shell'}
      onClick={() => {
        showExport(false)
        suggesting(false)
      }}
    >
      {menu && <div className="scrim" onClick={() => toggle(false)} />}
      <aside className={'sidebar ' + (menu ? 'show' : '')}>
        <button className="brand" onClick={() => nav('Launchpad')}>
          <img alt="" src="./vouchforge.svg" width="37" height="37" />
          <span>
            Vouch<b>Forge</b>
          </span>
        </button>
        <div className="navlist">
          {menus.map((g) => (
            <nav key={g.title}>
              <h4>{g.title}</h4>
              {g.items.map(([v, Icon]) => (
                <button key={v} aria-current={view === v ? 'page' : undefined} onClick={() => nav(v)}>
                  <Icon />
                  {v}
                  {v === 'PactWatch' && book.watches.length > 0 && <small>{book.watches.length}</small>}
                  {v === 'Launch studio' && <em>DEV</em>}
                </button>
              ))}
            </nav>
          ))}
        </div>
        <div className="sideend">
          <button onClick={() => nav('Guide')}>
            <CircleHelp size={18} />
            Guide &amp; sources
          </button>
          <button onClick={() => nav('Profile')} className="workspace">
            <span>
              <Database size={16} />
            </span>
            <span>
              {book.profile.name || 'My workspace'}
              <small>{status}</small>
            </span>
          </button>
        </div>
      </aside>
      <section className="main">
        <header className="mast">
          <div className="wrap headerbar">
            <button className="icon mobile" aria-label="Menu" onClick={() => toggle(!menu)}>
              <Menu />
            </button>
            <form
              className="search"
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault()
                openMint(search)
              }}
            >
              <Search size={18} />
              <input
                ref={input}
                aria-label="Solana mint address"
                placeholder="Search by Solana mint address"
                autoComplete="off"
                spellCheck={false}
                value={search}
                onChange={(e) => {
                  write(e.target.value)
                  fail('')
                  suggesting(true)
                }}
                onFocus={() => suggesting(true)}
              />
              {search ? (
                <>
                  <button
                    type="button"
                    className="icon"
                    aria-label="Clear search"
                    onClick={() => {
                      write('')
                      fail('')
                      input.current?.focus()
                    }}
                  >
                    <X size={15} />
                  </button>
                  <button className="btn primary" type="submit">
                    Scan <ArrowRight size={14} />
                  </button>
                </>
              ) : (
                <>
                  <kbd>/</kbd>
                  <button
                    className="icon paste"
                    type="button"
                    aria-label="Paste address"
                    title="Paste address"
                    onClick={async () => {
                      try {
                        const v = await navigator.clipboard.readText()
                        write(v.trim())
                        fail('')
                        suggesting(true)
                        input.current?.focus()
                      } catch {
                        input.current?.focus()
                        fail('Use Ctrl or ⌘ + V to paste your address.')
                      }
                    }}
                  >
                    <Clipboard size={16} />
                  </button>
                </>
              )}
              {suggest && (
                <div className="popover choices">
                  {err && (
                    <p className="bad" role="alert">
                      {err}
                    </p>
                  )}
                  {search && valid(search.trim()) && (
                    <button type="submit">
                      <ScanLine size={16} />
                      Scan {short(search.trim())}
                      <ArrowRight size={15} />
                    </button>
                  )}
                  <h4>Quick scans</h4>
                  {examples.map((x) => (
                    <button type="button" key={x.mint} onClick={() => openMint(x.mint)}>
                      <Avatar {...x} />
                      <b>{x.symbol}</b>
                      <small className="mono">{short(x.mint)}</small>
                    </button>
                  ))}
                  {!!book.recent.length && (
                    <>
                      <h4>Recent</h4>
                      {book.recent.slice(0, 4).map((x) => (
                        <button key={x.mint} type="button" onClick={() => openMint(x.mint)}>
                          <History size={16} />
                          {x.symbol}
                          <small className="mono">{short(x.mint)}</small>
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
            </form>
            <div className="right">
              <div className="network">
                <Solana />
                {isDev ? 'Devnet' : 'Solana'} <i />
              </div>
              <button
                className="icon bell"
                title="Alert log"
                aria-label="Alert log"
                onClick={() => nav('PactWatch')}
              >
                <Bell size={19} />
                {unread > 0 && <i>{unread}</i>}
              </button>
              <button
                aria-label="Launch studio"
                className="btn primary launch"
                onClick={() => nav('Launch studio')}
              >
                <Plus size={17} />
                <span>Launch studio</span>
              </button>
            </div>
          </div>
        </header>
        <main className="wrap stack">
          <div className="crumb">
            <button onClick={() => nav('Launchpad')}>VouchForge</button>
            <ChevronRight size={13} />
            {view}
            {isScan && (
              <div className="sourceclock">
                <i className={pending ? 'pulse' : archive ? 'historical' : ok ? 'online' : 'historical'} />
                {pending
                  ? 'Checking sources'
                  : archive
                    ? 'Launch snapshot'
                    : ok
                      ? ok + '/6 feeds · ' + new Date(at).toLocaleTimeString()
                      : 'No sources available'}
                <button
                  className="icon"
                  title="Refresh data"
                  aria-label="Refresh data"
                  onClick={() => {
                    record(false)
                    update((x) => x + 1)
                  }}
                  disabled={pending}
                >
                  <RefreshCw className={pending ? 'spin' : ''} size={15} />
                </button>
              </div>
            )}
          </div>
          {isScan ? (
            <>
              <div className="tokenrow">
                <Avatar mint={m} symbol={r.symbol} />
                <div className="identity">
                  <h1>
                    {r.name} {r.symbol && <span>{r.symbol}</span>}
                  </h1>
                  <div className="address">
                    <span title={m} className="mono">
                      {shorten(m)}
                    </span>
                    <CopyButton value={m} />
                    <a
                      aria-label="Open mint on Solscan"
                      href={urls(m).chain}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <ExternalLink size={14} />
                    </a>
                    <span className="separator" />
                    <Solana />
                    Solana
                  </div>
                </div>
                <div className="actions">
                  <button
                    className="btn"
                    title={starred ? 'Remove from saved tokens' : 'Save token'}
                    aria-label="Save token"
                    aria-pressed={starred}
                    disabled={!ready}
                    onClick={star}
                  >
                    <Star size={17} fill={starred ? '#f4b941' : 'none'} />
                    <span>{starred ? 'Saved' : 'Save'}</span>
                  </button>
                  <div className="export" onClick={(e) => e.stopPropagation()}>
                    <button className="btn" aria-label="Export report" onClick={() => showExport(!exp)}>
                      <ArrowDownToLine size={16} />
                      <span>Export</span>
                      <ChevronDown size={13} />
                    </button>
                    {exp && (
                      <div className="popover">
                        <button onClick={() => exportFile('json')}>
                          <FileJson size={16} />
                          Report JSON
                        </button>
                        <button disabled={!r.holders.length} onClick={() => exportFile('csv')}>
                          <FileSpreadsheet size={16} />
                          Holders CSV
                        </button>
                        <button onClick={() => exportFile('print')}>
                          <Printer size={16} />
                          Print view
                        </button>
                      </div>
                    )}
                  </div>
                  <button className="btn primary" onClick={() => nav('PactWatch')}>
                    <Radio size={16} />
                    <span>Watch</span>
                  </button>
                </div>
              </div>
              {m === PACT && (
                <div className="range">
                  <div className="segment">
                    <button
                      aria-pressed={!archive}
                      onClick={() => {
                        record(false)
                        if (!pending) update((x) => x + 1)
                      }}
                    >
                      Live report
                    </button>
                    <button aria-pressed={archive} onClick={() => record(true)}>
                      Launch snapshot
                    </button>
                  </div>
                  {archive ? (
                    <span>
                      Dec 30, 2026 · 23:26 UTC
                      {!historic && (pending ? ' · Fetching live data' : ' · Live data unavailable')}
                    </span>
                  ) : (
                    <span>Solana mainnet</span>
                  )}
                </div>
              )}
              {!archive && (
                <label className="auto">
                  <input type="checkbox" checked={auto} onChange={(e) => repeat(e.target.checked)} />
                  Refresh every minute
                </label>
              )}
              {(r.riskCount > 0 || flags.length > 0 || missingReport || !r.available || r.invalid) && (
                <div className="notice">
                  <TriangleAlert size={17} />
                  <span>
                    {r.invalid ? (
                      <>
                        <b>Invalid mint.</b> The account was absent or the wrong type at the reported slot.
                      </>
                    ) : !r.available ? (
                      <b>
                        {pending
                          ? 'Looking up this mint…'
                          : 'No token data returned. Check the address and retry.'}
                      </b>
                    ) : (
                      <>
                        {r.riskCount > 0 && (
                          <b>
                            {b.rug?.fallbackAt ? 'Cached · ' : ''}
                            {r.riskCount} RugCheck {r.riskCount === 1 ? 'finding' : 'findings'} to review.
                          </b>
                        )}{' '}
                        {!!flags.length && (
                          <>
                            {flags.length} token {flags.length === 1 ? 'check needs' : 'checks need'}{' '}
                            attention.{' '}
                          </>
                        )}
                        {missingReport && 'Current RugCheck findings unavailable.'}
                      </>
                    )}
                  </span>
                  <button
                    onClick={() =>
                      go(r.available && !r.invalid && (r.riskCount || flags.length) ? 'Checks' : 'Sources')
                    }
                  >
                    Review <ArrowRight size={14} />
                  </button>
                </div>
              )}
              <Metrics r={r} archive={archive} />
              {view === 'Overview' ? (
                <>
                  <div className="marketGrid">
                    <Price key={m + archive} r={r} archive={archive} go={go} tick={at} />
                    <Distribution r={r} key={m} go={go} />
                  </div>
                  <Review r={r} go={go} nav={nav} />
                </>
              ) : (
                <>
                  <div className="tabs">
                    {[
                      'Checks',
                      'Holders',
                      'Creator',
                      'Markets',
                      ...(m === PACT ? ['Disclosures', 'Ledger'] : []),
                      'Sources',
                    ].map((t) => (
                      <button
                        key={t}
                        aria-pressed={t === tab}
                        onClick={() => {
                          if (t === 'Disclosures' || tab === 'Disclosures') go(t)
                          else setTab(t)
                        }}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                  {m === PACT && tab === 'Disclosures' ? (
                    <PactDisclosures mint={m} b={b} archive={archive} go={go} />
                  ) : tab === 'Ledger' ? (
                    <Ledger />
                  ) : (
                    <Panels {...props} tab={tab} go={go} />
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <div className="sectionTitle">
                <h1>{view}</h1>
                <p>{descriptions[view]}</p>
                {['PactScore', 'PactWatch'].includes(view) && (
                  <button className="btn" onClick={() => nav('Overview')}>
                    <Avatar mint={m} symbol={r.symbol} />
                    {r.symbol || short(m)}
                    {archive ? ' · Archive' : ''}
                    <ArrowUpRight size={14} />
                  </button>
                )}
              </div>
              {!ready ? (
                <p>Opening workspace…</p>
              ) : view === 'PactWatch' ? (
                <Watch {...props} />
              ) : view === 'PactScore' ? (
                <Score key={m} {...props} />
              ) : view === 'Launch studio' ? (
                <Studio {...props} seed={launchSeed} />
              ) : view === 'PactLock' ? (
                <Locks {...props} />
              ) : view === 'Commitments' ? (
                <Promises {...props} />
              ) : view === 'Profile' ? (
                <Profile {...props} />
              ) : view === 'Guide' ? (
                <Guide />
              ) : (
                <div className="columns">
                  {[book.stars, book.recent].map((items, i) => (
                    <article key={i} className="panel piece">
                      <h3>{i ? 'Recent scans' : 'Saved mints'}</h3>
                      {items.length ? (
                        items.map((x) => (
                          <button className="saved" key={x.mint} onClick={() => openMint(x.mint)}>
                            <Avatar {...x} />
                            <b>{x.symbol}</b>
                            <span className="mono">{shorten(x.mint)}</span>
                            <ArrowRight size={15} />
                          </button>
                        ))
                      ) : (
                        <p className="empty">
                          {i
                            ? 'Your successful scans will appear here.'
                            : 'Select Save on a token report to add it here.'}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
          {isDev && ready && <Receipts book={book} />}
          <footer className="spread">
            <span>Solana research · Read-only mainnet</span>
            <button onClick={() => nav('Guide')}>
              Methods &amp; sources <ArrowUpRight size={14} />
            </button>
          </footer>
        </main>
      </section>
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </div>
  )
}
