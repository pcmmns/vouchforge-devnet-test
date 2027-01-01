import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronDown } from 'lucide-react'
import { digest, pumpRecord, testMetadataUri, type Draft } from '../lib/book'
import { checkSigningRelease, loadDevnet } from '../scripts/release'
import { currentPhantomAddress, watchSigner } from '../scripts/wallet-readiness'
import type { Preview, Receipt } from '../lib/devnet.mjs'
import { CopyableRecord, CopyButton, Link } from './report'
import { Address } from './receipts'
import { proofPath } from './proof'
import { passportPath } from '../lib/passport'
import { WalletCheck } from './wallet-check'
import { shrinkPicture, uploadPicture } from './picture'
import { uploadOrigin } from '../lib/uploads.mjs'

export type TokenIdentity = Pick<Draft, 'name' | 'symbol'> & { wallet?: string }

export function tokenInput(name: string, ticker: string) {
  const token = { name: name.trim(), symbol: ticker.trim().replace(/^\$/, '') }
  const error =
    !token.name || new TextEncoder().encode(token.name).length > 32 || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(token.name)
      ? 'Enter a token name of 32 bytes or less, without control characters.'
      : !/^[a-zA-Z0-9]{2,10}$/.test(token.symbol)
        ? 'Use 2–10 letters or digits for your ticker.'
        : ''
  return { ...token, symbol: token.symbol.toUpperCase(), error }
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.')
const unsettled = (r: Receipt) => ['pending', 'confirmed', 'unresolved'].includes(r.status)
type Kit = Awaited<ReturnType<typeof loadDevnet>>

export function Launchpad({
  nav,
  start,
  drafts,
}: {
  nav: (view: string) => void
  start: (token: TokenIdentity) => void
  drafts: Draft[]
}) {
  const [name, setName] = useState('')
  const [symbol, setSymbol] = useState('')
  const [picture, setPicture] = useState('')
  const [pictureState, setPictureState] = useState<'empty' | 'processing' | 'ready' | 'error'>('empty')
  const pictureStatus = useRef<'empty' | 'processing' | 'ready' | 'error'>('empty')
  const pictureRevision = useRef(0)
  const [wallet, setWallet] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [review, setReview] = useState<{ preview: Preview; hash: string }>()
  const [last, setLast] = useState<Receipt>()
  const [earlier, setEarlier] = useState<Receipt[]>([])
  const [advanced, setAdvanced] = useState(false)
  const [kit, setKit] = useState<Kit>()
  // Bumped whenever a pending approval must no longer be honoured.
  const revision = useRef(0)

  useEffect(() => {
    let active = true
    let loaded: Kit | undefined
    const read = () => {
      if (!loaded) return
      try {
        const pumps = loaded.receipts().filter((r) => r.intent.kind === 'pump')
        const [newest, ...rest] = pumps.sort((a, b) => b.submittedAt - a.submittedAt)
        setLast(newest)
        setEarlier(rest.filter((r) => !['failed', 'expired'].includes(r.status)).slice(0, 5))
      } catch (e) {
        setError(errorText(e))
      }
    }
    loadDevnet().then(
      (module) => {
        if (!active) return
        loaded = module
        setKit(module)
        read()
      },
      () => {
        if (active) setError('Could not load wallet tools. Refresh to retry.')
      },
    )
    window.addEventListener('vouchforge:receipt', read)
    window.addEventListener('storage', read)
    return () => {
      active = false
      revision.current++
      pictureRevision.current++
      window.removeEventListener('vouchforge:receipt', read)
      window.removeEventListener('storage', read)
    }
  }, [])
  useEffect(() => {
    if (!wallet) return
    return watchSigner(() => {
      revision.current++
      setWallet('')
      setReview(undefined)
      setError('Wallet changed or disconnected. Connect again.')
    })
  }, [wallet])
  const pendingSignature = last && unsettled(last) ? last.signature : ''
  useEffect(() => {
    if (!kit || !pendingSignature) return
    const timer = window.setInterval(() => {
      if (!document.hidden) kit.refreshReceipt(pendingSignature).then(setLast, () => {})
    }, 20_000)
    return () => window.clearInterval(timer)
  }, [kit, pendingSignature])

  async function run(step: string, action: () => Promise<void>) {
    if (!kit || busy) return
    setError('')
    setBusy(step)
    try {
      await action()
    } catch (e) {
      // A used or expired quote can't be signed again, so always return to the form.
      setReview(undefined)
      setError(errorText(e))
    } finally {
      setBusy('')
    }
  }
  const connect = () =>
    run('Connecting…', async () => setWallet(await kit!.connectDevnet(checkSigningRelease)))
  function choose(file?: File) {
    if (!file) return
    const selected = ++pictureRevision.current
    pictureStatus.current = 'processing'
    setPictureState('processing')
    setPicture('')
    setError('')
    shrinkPicture(file).then(
      (data) => {
        if (selected !== pictureRevision.current) return
        pictureStatus.current = 'ready'
        setPictureState('ready')
        setPicture(data)
      },
      (e) => {
        if (selected !== pictureRevision.current) return
        pictureStatus.current = 'error'
        setPictureState('error')
        setError(errorText(e))
      },
    )
  }
  function removePicture() {
    pictureRevision.current++
    pictureStatus.current = 'empty'
    setPictureState('empty')
    setPicture('')
    setError('')
  }
  function launch() {
    if (pictureStatus.current === 'processing') return setError('Wait for your picture to finish processing.')
    if (pictureStatus.current === 'error') return setError('Choose another picture or remove it before launching.')
    const token = tokenInput(name, symbol)
    if (token.error) return setError(token.error)
    void run('Preparing your launch…', async () => {
      let owner = wallet
      if (!owner || currentPhantomAddress() !== owner) {
        owner = await kit!.connectDevnet(checkSigningRelease)
        setWallet(owner)
      }
      const started = revision.current
      await checkSigningRelease()
      const uri = picture ? await uploadPicture(token, picture) : testMetadataUri
      const hash = await digest(pumpRecord(token.name, token.symbol, uri))
      const preview = await kit!.buildPumpLaunch({
        owner,
        name: token.name,
        symbol: token.symbol,
        uri,
      })
      if (revision.current === started) setReview({ preview, hash })
    })
  }
  function approve() {
    if (!review) return
    const started = revision.current
    void run('Check Phantom…', async () => {
      const receipt = await kit!.submitDevnet(review.preview, {
        digest: review.hash,
        guard: checkSigningRelease,
        current: () => revision.current === started,
      })
      setReview(undefined)
      setLast(receipt)
    })
  }
  function cancel() {
    revision.current++
    setReview(undefined)
  }

  const p = review?.preview
  const token = p?.tokenMetadata
  return (
    <div className="pad">
      <header className="padHeader">
        <a className="padBrand" href="./" aria-label="VouchForge home">
          <img src="./vouchforge.svg" width="32" height="32" alt="" />
          <span>
            Vouch<b>Forge</b>
          </span>
        </a>
        {wallet ? (
          <span className="padPill padConnected" role="status">
            <span className="padSr">Phantom connected </span>
            {wallet.slice(0, 4)}…{wallet.slice(-4)}
          </span>
        ) : (
          <button className="padPill" type="button" disabled={!kit || !!busy} onClick={connect}>
            Connect Phantom
          </button>
        )}
      </header>
      <main className="padMain">
        <div className="padHero">
          <span className="padNet">Devnet only</span>
          <h1>Launch your token</h1>
          <p className="padLead">
            A Pump.fun test launch on Solana devnet, with a proof page you can share. No real money.
          </p>
          <ul className="padChips">
            <li>1B supply</li>
            <li>No mint authority</li>
            <li>Proof page</li>
          </ul>
        </div>

        {p && token ? (
          <section className="padCard" aria-label="Confirm launch">
            {picture && <img className="padPicture" src={picture} alt="Token picture" />}
            <h2>
              {token.name} <span>${token.symbol}</span>
            </h2>
            <dl>
              <dt>Supply</dt>
              <dd>1,000,000,000</dd>
              <dt>Cost</dt>
              <dd>{p.estimatedDebitLamports / 1e9} test SOL</dd>
            </dl>
            <button className="padPrimary" type="button" disabled={!!busy} onClick={approve}>
              Approve in Phantom <ArrowRight size={18} />
            </button>
            <button className="padText" type="button" disabled={!!busy} onClick={cancel}>
              Cancel
            </button>
            <p className="padSmall">Approve within a minute, or the quote expires.</p>
            {!picture && (
              <p className="padSmall">
                This test uses placeholder token metadata and the VouchForge logo.
              </p>
            )}
            <details>
              <summary>Details</summary>
              <Address title="Wallet" value={p.owner} />
              <Address title="Mint" value={p.mint} />
              <Address title="Program" value={p.program} />
              <Address title="Token info file" value={token.uri} />
              <p className="padSmall">
                Network fee {p.feeLamports / 1e9} SOL. Cost limit {p.limitLamports / 1e9} test SOL. Valid
                through block {p.lastValidBlockHeight}. A temporary mint key stays in memory only.
              </p>
              <CopyableRecord
                title="View and copy exact record"
                what="exact record"
                value={{
                  record: pumpRecord(token.name, token.symbol, token.uri),
                  sha256: review.hash,
                }}
              />
            </details>
          </section>
        ) : (
          <form
            className="padForm"
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault()
              launch()
            }}
          >
            <div className="padToken" aria-hidden="true">
              <span className="padAvatar">
                {picture ? (
                  <img src={picture} alt="" />
                ) : (
                  symbol.trim().replace(/^\$/, '').charAt(0).toUpperCase() || '?'
                )}
              </span>
              <span>
                <strong>{name.trim() || 'Your token'}</strong>
                <small>${symbol.trim().replace(/^\$/, '').toUpperCase() || 'TICKER'}</small>
              </span>
              <em>Preview</em>
            </div>
            <label>
              Token name
              <input
                placeholder="My test token"
                value={name}
                disabled={!!busy}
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
                placeholder="TEST"
                value={symbol}
                disabled={!!busy}
                autoCapitalize="characters"
                spellCheck={false}
                onChange={(e) => {
                  setSymbol(e.target.value)
                  setError('')
                }}
              />
            </label>
            {uploadOrigin && (
              <>
                <label className="padUpload">
                  {picture && <img className="padPicture" src={picture} alt="Token picture" />}
                  <span>{pictureState === 'processing' ? 'Preparing picture…' : picture ? 'Change picture' : 'Add picture (optional)'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={!!busy}
                    onChange={(e) => {
                      choose(e.target.files?.[0])
                      e.target.value = ''
                    }}
                  />
                </label>
                {pictureState !== 'empty' && (
                  <button className="padText" type="button" disabled={!!busy} onClick={removePicture}>
                    Remove picture
                  </button>
                )}
                <p className="padSmall">Pictures are public. Only use ones you have the right to share.</p>
              </>
            )}
            <button className="padPrimary" type="submit" disabled={!kit || !!busy || pictureState === 'processing' || pictureState === 'error'}>
              Launch on devnet <ArrowRight size={18} />
            </button>
          </form>
        )}

        {busy && (
          <p className="padStatus" role="status">
            {busy}
          </p>
        )}
        {error && (
          <p className="padError" role="alert">
            {error}
          </p>
        )}

        {last && last.intent.kind === 'pump' && (
          <section className="padCard" aria-label="Last launch">
            <h3>
              {last.intent.input.name}: {last.status}
            </h3>
            <p className="padSmall">{last.detail}</p>
            <p className="padSmall">
              Mint {last.mint.slice(0, 6)}…{last.mint.slice(-4)} <CopyButton value={last.mint} />
            </p>
            {!['failed', 'expired'].includes(last.status) && (
              <a className="padSecondary" href={proofPath(last.mint)}>
                Open proof page
              </a>
            )}
            <div className="padRow">
              <Link
                href={
                  'https://explorer.solana.com/tx/' +
                  encodeURIComponent(last.signature) +
                  '?cluster=devnet'
                }
              >
                View on Explorer
              </Link>
              {unsettled(last) && (
                <button
                  className="padText"
                  type="button"
                  disabled={!!busy}
                  onClick={() =>
                    run('Checking…', async () => setLast(await kit!.refreshReceipt(last.signature)))
                  }
                >
                  Check status
                </button>
              )}
            </div>
          </section>
        )}

        {earlier.length > 0 && (
          <section className="padCard" aria-label="Earlier launches">
            <h3>Earlier launches</h3>
            <ul className="padHistory">
              {earlier.map(
                (r) =>
                  r.intent.kind === 'pump' && (
                    <li key={r.signature}>
                      <a href={proofPath(r.mint)}>
                        <span>
                          {r.intent.input.name} <small>${r.intent.input.symbol}</small>
                        </span>
                        <small>{r.status} →</small>
                      </a>
                    </li>
                  ),
              )}
            </ul>
          </section>
        )}

        {wallet && (
          <a className="padSecondary" href={passportPath(wallet)}>
            My creator passport
          </a>
        )}

        <p className="padSmall">
          Need test SOL? <Link href="https://devnetfaucet.org">Get some free</Link>
        </p>
        <p className="padSmall">
          Experimental test site, not independently audited. Mainnet launches are not available yet. Never
          enter a seed phrase.
        </p>

        <button
          className="padAdvanced"
          type="button"
          aria-expanded={advanced}
          aria-controls="padTools"
          onClick={() => setAdvanced(!advanced)}
        >
          Advanced <ChevronDown size={16} />
        </button>
        {advanced && (
          <div id="padTools" className="padTools">
            <button
              type="button"
              onClick={() => {
                const typed = { name: name.trim(), symbol: symbol.trim().toUpperCase() }
                if (drafts.length && !typed.name && !typed.symbol) return nav('Launch studio')
                start({ ...typed, ...(wallet ? { wallet } : {}) })
              }}
            >
              Launch studio: drafts, test mint, allocations, receipts
            </button>
            <button type="button" onClick={() => nav('PactLock')}>
              Vesting
            </button>
            <button type="button" onClick={() => nav('Commitments')}>
              Commitments
            </button>
            <button type="button" onClick={() => nav('Overview')}>
              Research
            </button>
            <button type="button" onClick={() => nav('Guide')}>
              Guide
            </button>
            <WalletCheck />
          </div>
        )}
      </main>
    </div>
  )
}
