'use client'
import { useState } from 'react'
import { CopyableRecord, Link } from './report'
import { walletReadiness } from '../scripts/wallet-readiness'

export function WalletCheck() {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Awaited<ReturnType<typeof walletReadiness>>>()
  const [error, setError] = useState('')
  return (
    <details className="recordJson walletReadiness">
      <summary>Check Phantom and browser support</summary>
      <p className="fine">
        This checks your browser and the app’s devnet connection without opening a wallet or requesting a
        signature. In Phantom select Settings → Developer Settings → Testnet Mode → Solana Devnet. Confirm
        the banner before approving.
      </p>
      <div className="actions">
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={async () => {
            setResult(undefined)
            setError('')
            setBusy(true)
            try {
              setResult(await walletReadiness())
            } catch {
              setError('Could not complete the browser checks.')
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? 'Checking…' : 'Run browser checks'}
        </button>
        <Link href="https://help.phantom.com/articles/view-testnets-in-phantom-5997313271699">
          Phantom guide
        </Link>
      </div>
      {error && <p role="alert">{error}</p>}
      {result && (
        <div role="status">
          {result.checks.map((x) => (
            <div key={x.label} className="walletTest">
              <b>{x.label}</b>
              <span className={x.ok ? 'good' : 'warn'}>{x.ok ? 'Passed' : 'Check required'}</span>
              <small>{x.note}</small>
            </div>
          ))}
          <p className="fine">
            These results do not prove a wallet signature or guarantee the selected network in Phantom.
            Mainnet signing is disabled.
          </p>
          <CopyableRecord title="View and copy results" what="browser check results" value={result} />
        </div>
      )}
    </details>
  )
}
