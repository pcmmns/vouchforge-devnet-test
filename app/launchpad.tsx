import { useEffect, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  FolderOpen,
  Menu,
  X,
  LockKeyhole,
  ScrollText,
  BookOpen,
} from 'lucide-react'
import type { Draft } from '../lib/book'
import { checkSigningRelease, loadDevnet } from '../scripts/release'
import { currentPhantomAddress, watchSigner } from '../scripts/wallet-readiness'
import { Coin } from './coin'

export type TokenIdentity = Pick<Draft, 'name' | 'symbol'> & { wallet?: string }

export function Launchpad({
  nav,
  start,
  drafts,
}: {
  nav: (view: string) => void
  start: (token: TokenIdentity) => void
  drafts: Draft[]
}) {
  const [menu, toggle] = useState(false)
  const [name, setName] = useState('')
  const [symbol, setSymbol] = useState('')
  const [error, setError] = useState('')
  const [wallet, setWallet] = useState('')
  const [walletError, setWalletError] = useState('')
  const [connecting, setConnecting] = useState(false)
  const [kit, setKit] = useState<Awaited<ReturnType<typeof loadDevnet>>>()
  useEffect(() => {
    let active = true
    loadDevnet().then(
      (module) => { if (active) setKit(module) },
      () => { if (active) setWalletError('Could not load wallet tools. Refresh to retry.') },
    )
    return () => { active = false }
  }, [])
  useEffect(() => {
    if (!wallet) return
    return watchSigner(() => {
      setWallet('')
      setWalletError('Wallet changed or disconnected. Connect again to use it for a new launch.')
    })
  }, [wallet])
  async function connect() {
    if (!kit || connecting) return
    setWalletError('')
    setConnecting(true)
    try {
      setWallet(await kit.connectDevnet(checkSigningRelease))
    } catch (e) {
      setWalletError(e instanceof Error ? e.message : 'Wallet connection failed. Try again.')
    } finally {
      setConnecting(false)
    }
  }
  const code = symbol.trim().replace(/^\$/, '')
  const ticker = code.toUpperCase()
  const validTicker = /^[a-zA-Z0-9]{2,10}$/.test(code)
  return (
    <div
      className="pad"
      onKeyDown={(event) => {
        if (event.key === 'Escape') toggle(false)
      }}
    >
      <header className="padHeader">
        <div className="padWidth padBar">
          <a className="padBrand" href="./" aria-label="VouchForge home">
            <img src="./vouchforge.svg" width="35" height="35" alt="" />
            <span>
              Vouch<b>Forge</b>
            </span>
          </a>
          <nav id="padNav" className={menu ? 'expanded' : ''} aria-label="Main">
            <a href="./" aria-current="page">
              Launchpad
            </a>
            <button onClick={() => { toggle(false); nav('PactLock') }}>Vesting</button>
            <button onClick={() => { toggle(false); nav('Commitments') }}>Commitments</button>
            <button onClick={() => { toggle(false); nav('Overview') }}>Research</button>
          </nav>
          <button className="padWorkspace" onClick={() => nav(drafts.length ? 'Launch studio' : 'Profile')}>
            <FolderOpen size={17} />
            {drafts.length ? 'My drafts (' + drafts.length + ')' : 'Workspace'}
          </button>
          <button
            className="padMenu"
            aria-label="Menu"
            aria-expanded={menu}
            aria-controls="padNav"
            onClick={() => toggle(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <main>
        <section className="padHero" aria-labelledby="padTitle">
          <div className="padWidth padGrid">
            <div className="padIntro">
              <div className="padNet">
                <svg width="19" height="16" viewBox="0 0 22 18" aria-hidden="true">
                  <path fill="#69e7bf" d="M4 0H22L18 4H0Z" />
                  <path fill="#88acf9" d="M0 7H18L22 11H4Z" />
                  <path fill="#ba87ff" d="M4 14H22L18 18H0Z" />
                </svg>
                Solana devnet
              </div>
              <h1 id="padTitle">
                Launch your token
                <br />
                on <span>Solana.</span>
              </h1>
              <p>Define your supply, plan vesting and test your first mint with devnet SOL.</p>
              <button className="padWallet" type="button" disabled={!kit || connecting} onClick={connect}>
                {connecting ? 'Connecting…' : wallet ? 'Reconnect Phantom' : 'Connect Phantom'}
              </button>
              {wallet && <div className="padWalletStatus" role="status">Connected: {wallet.slice(0, 6)}…{wallet.slice(-4)}. No transaction signed; reconnect in review before signing.</div>}
              {walletError && <div className="padWalletError" role="alert">{walletError}</div>}
              <form
                autoComplete="off"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (new TextEncoder().encode(name.trim()).length > 32)
                    return setError('Use a token name of 32 bytes or less.')
                  if (symbol.trim() && !validTicker)
                    return setError('Use 2–10 letters or digits for your ticker.')
                  if (wallet && currentPhantomAddress() !== wallet) {
                    setWallet('')
                    return setWalletError('Wallet changed or disconnected. Connect again to use it for a new launch.')
                  }
                  start({ name: name.trim(), symbol: ticker, ...(wallet ? { wallet } : {}) })
                }}
              >
                <label>
                  Token name
                  <input
                    placeholder="Your token name"
                    value={name}
                    spellCheck={false}
                    onChange={(e) => {
                      setName(e.target.value)
                      setError('')
                    }}
                  />
                </label>
                <label>
                  Ticker
                  <input
                    placeholder="TOKEN"
                    value={symbol}
                    autoCapitalize="characters"
                    spellCheck={false}
                    onChange={(e) => {
                      setSymbol(e.target.value)
                      setError('')
                    }}
                  />
                </label>
                {error && <div role="alert">{error}</div>}
                <button type="submit">
                  Start a launch <ArrowRight size={18} />
                </button>
                <small>No wallet needed to draft. Test tokens only.</small>
              </form>
            </div>
            <Coin ticker={validTicker ? ticker : ''} />
          </div>
        </section>
        <section className="padProject" aria-labelledby="projectTitle">
          <div className="padWidth padProjectInner">
            <div className="padMark">
              <img alt="" src="./vouchforge.svg" width="42" height="42" />
            </div>
            <div>
              <h2 id="projectTitle">
                VouchForge <span>Devnet preview</span>
              </h2>
              <p>Mainnet launches are not available yet. Draft and test your launch on Solana devnet.</p>
            </div>
          </div>
        </section>
        <section className="padWidth padTools" aria-label="Launch tools">
          <button onClick={() => nav('PactLock')}>
            <LockKeyhole />
            <span>
              <strong>Plan vesting</strong>Preview a Streamflow release schedule.
            </span>
            <ArrowUpRight />
          </button>
          <button onClick={() => nav('Commitments')}>
            <ScrollText />
            <span>
              <strong>Track commitments</strong>Record milestones and link evidence.
            </span>
            <ArrowUpRight />
          </button>
          <button onClick={() => nav('Guide')}>
            <BookOpen />
            <span>
              <strong>Read the guide</strong>Learn how to test a mint on devnet.
            </span>
            <ArrowUpRight />
          </button>
        </section>
      </main>
    </div>
  )
}
