import { checkSigningRelease, loadDevnet } from './release'

type EventName = 'accountChanged' | 'disconnect'
type Provider = {
  isPhantom?: boolean
  connect?: unknown
  signTransaction?: unknown
  publicKey?: { toBase58(): string } | null
  on?: (event: EventName, fn: () => void) => void
  removeListener?: (event: EventName, fn: () => void) => void
}
function injected() {
  return (window as Window & { phantom?: { solana?: Provider } }).phantom?.solana
}
export function currentPhantomAddress() {
  const provider = injected()
  return provider?.isPhantom === true ? provider.publicKey?.toBase58() : undefined
}
export function watchSigner(reset: () => void) {
  const wallet = injected()
  if (!wallet?.on || !wallet.removeListener) return () => {}
  const events: EventName[] = ['accountChanged', 'disconnect']
  for (const event of events) wallet.on(event, reset)
  return () => {
    for (const event of events) wallet.removeListener?.(event, reset)
  }
}
export type Check = { label: string; ok: boolean; note: string }
export async function walletReadiness() {
  const checks: Check[] = []
  const record = async (label: string, test: () => void | Promise<void>, success: string) => {
    try {
      await test()
      checks.push({ label, ok: true, note: success })
    } catch (error) {
      checks.push({ label, ok: false, note: error instanceof Error ? error.message : 'Check failed.' })
    }
  }
  await record(
    'Phantom extension',
    () => {
      const p = injected()
      if (
        p?.isPhantom !== true ||
        typeof p.connect !== 'function' ||
        typeof p.signTransaction !== 'function'
      )
        throw Error(
          'No compatible Phantom provider detected. Open in a browser with the extension enabled.',
        )
    },
    'Provider detected. Approval still needs a separate wallet test.',
  )
  await record(
    'Receipt storage',
    () => {
      const id = 'vouchforge.check/' + crypto.randomUUID()
      const storage = window.localStorage
      try {
        storage.setItem(id, id)
        if (storage.getItem(id) !== id) throw Error('Receipt write failed.')
      } finally {
        storage.removeItem(id)
      }
    },
    'A temporary entry was saved, read and removed.',
  )
  await record(
    'Cross-tab lock',
    async () => {
      if (!navigator.locks?.request) throw Error('Web Locks are required.')
      await navigator.locks.request(
        'vouchforge.check/' + crypto.randomUUID(),
        { ifAvailable: true },
        async (lock) => {
          if (!lock) throw Error('Browser lock unavailable.')
        },
      )
    },
    'The browser granted and released a test lock.',
  )
  await record(
    'Signing policy',
    checkSigningRelease,
    'This build is permitted to request devnet signatures.',
  )
  await record(
    'Solana network',
    async () => {
      await (await loadDevnet()).assertDevnet()
    },
    'RPC returned the expected devnet genesis hash.',
  )
  return {
    network: 'devnet',
    at: new Date().toISOString(),
    entry: document.querySelector<HTMLScriptElement>('script[type="module"][integrity]')?.integrity ?? null,
    checks,
  }
}
