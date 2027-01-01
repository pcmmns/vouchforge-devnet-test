import { useCallback, useEffect, useState } from 'react'
import { loadDevnet } from '../scripts/release'
import type { PumpFacts } from '../lib/devnet.mjs'
import { CopyButton, Link } from './report'
import { Address } from './receipts'
import { pictureUrl } from './picture'
import { passportPath } from '../lib/passport'

export const proofPath = (mint: string) => './?proof=' + encodeURIComponent(mint)

export function factRows(f: PumpFacts): [label: string, value: string, good: boolean | null][] {
  return [
    ['Can more tokens be minted?', f.mintAuthority ? 'Yes' : 'No', !f.mintAuthority],
    ['Can wallets be frozen?', f.freezeAuthority ? 'Yes' : 'No', !f.freezeAuthority],
    ['Total supply', Number(f.supply).toLocaleString('en-US'), null],
    ['Creator wallet holds', f.creatorPercent + '%', null],
    ['Still on the bonding curve', f.curvePercent + '%', null],
    ['Bonding curve completed', f.complete ? 'Yes' : 'No', null],
  ]
}

export function Proof({ mint }: { mint: string }) {
  const [facts, setFacts] = useState<PumpFacts>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  const load = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      setFacts(await (await loadDevnet()).inspectPump(mint))
    } catch (e) {
      setFacts(undefined)
      setError(e instanceof Error ? e.message : 'Could not read this token. Try again.')
    } finally {
      setBusy(false)
    }
  }, [mint])
  useEffect(() => {
    void load()
  }, [load])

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
        <h1>Proof page</h1>
        <p className="padLead">Read live from Solana devnet, not from what the creator typed here.</p>
        {busy && (
          <p className="padStatus" role="status">
            Reading the chain…
          </p>
        )}
        {error && (
          <p className="padError" role="alert">
            {error}
          </p>
        )}
        {facts && (
          <section className="padCard" aria-label="Token facts">
            {pictureUrl(facts.uri) && (
              <img className="padPicture" src={pictureUrl(facts.uri)} alt="Token picture" />
            )}
            <h2>
              {facts.name} <span>${facts.symbol}</span>
            </h2>
            <label className="padCurve">
              Bonding curve sold: {facts.progress}%
              <progress max={100} value={facts.progress} />
            </label>
            <dl>
              {factRows(facts).map(([label, value, good]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd className={good === null ? '' : good ? 'padGood' : 'padBad'}>{value}</dd>
                </div>
              ))}
            </dl>
            <a className="padSecondary" href={passportPath(facts.creator)}>
              See the creator's promises
            </a>
            <p className="padSmall">
              These are facts, not a safety rating. Anyone can copy a name, and a creator can hold tokens in
              other wallets.
            </p>
            <details>
              <summary>Addresses</summary>
              <Address title="Mint" value={facts.mint} />
              <Address title="Creator" value={facts.creator} />
              {facts.metadataAuthority && (
                <Address title="Metadata authority" value={facts.metadataAuthority} />
              )}
              <Address title="Metadata link" value={facts.uri} />
            </details>
          </section>
        )}
        <div className="padRow">
          <span className="padSmall">
            Copy proof link <CopyButton value={new URL(proofPath(mint), window.location.href).href} />
          </span>
          <button className="padText" type="button" disabled={busy} onClick={() => void load()}>
            Refresh
          </button>
        </div>
        <Link
          href={'https://explorer.solana.com/address/' + encodeURIComponent(mint) + '?cluster=devnet'}
        >
          View on Explorer
        </Link>
        <a className="padPrimary" href="./">
          Launch your own
        </a>
      </main>
    </div>
  )
}
