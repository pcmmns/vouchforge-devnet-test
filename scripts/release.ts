// This import is bundled with the UI. There is no second executable to fetch by a mutable name.
export async function loadDevnet(): Promise<typeof import('../lib/devnet.mjs')> {
  return import('../devkit/devnet.mjs')
}

const unavailable = 'Signing is paused: the test site could not check its release policy. Check your connection and browser.'
const stale = 'Signing is paused: the test site returned an old cached policy. Try again later.'
const clock = 'Signing is paused: the release policy date was invalid or too far from your device time.'
const official = 'https://pcmmns.github.io'
const repo = '/vouchforge-devnet-test/'

function signingRoot(url: URL) {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  const root = url.origin === official ? repo : local && /^https?:$/.test(url.protocol) ? '/' : null
  if (!root || url.username || url.password || ![root, root + 'index.html'].includes(url.pathname))
    throw Error('Wallet actions require the official VouchForge page or a local preview.')
  return new URL(root, url.origin)
}

export function signingPolicyPath(now: number) {
  return 'policy/' + (Math.floor(now / 60_000) % 16) + '/signing-policy.txt'
}

// No cached permissions. A successful check only covers the operation about to run.
export async function checkSigningRelease(): Promise<void> {
  if (!window.isSecureContext || window.self !== window.top || navigator.serviceWorker?.controller)
    throw Error('Open VouchForge directly in a secure, top-level tab before using a wallet.')
  const root = signingRoot(new URL(window.location.href))
  const dev = import.meta.env?.DEV && root.origin !== official
  const entry = document.querySelector<HTMLScriptElement>('script[type="module"][integrity]')
  const expected = dev ? 'local-preview' : entry?.integrity
  if (
    !dev &&
    (!entry || entry.src !== import.meta.url || !/^sha384-[a-zA-Z0-9+/]{64}$/.test(entry.integrity))
  )
    throw Error('Signing is paused: the page and its loaded code do not match. Reload the test site.')
  const policy = new URL(signingPolicyPath(Date.now()), root)
  policy.searchParams.set('check', crypto.randomUUID())
  let response: Response
  try {
    response = await fetch(policy, {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      mode: 'same-origin',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(4000),
    })
  } catch {
    throw Error(unavailable)
  }
  if (
    response.status !== 200 ||
    response.redirected ||
    response.url !== policy.href ||
    !/^text\/plain(?:;|$)/i.test(response.headers.get('content-type') ?? '')
  )
    throw Error(unavailable)
  const age = Number(response.headers.get('age') ?? 0)
  const date = Date.parse(response.headers.get('date') ?? '')
  if (!Number.isFinite(age) || age < 0 || age > 60) throw Error(stale)
  if (!Number.isFinite(date) || Math.abs(Date.now() - date) > 60_000) throw Error(clock)
  let contents: string
  try {
    contents = await response.text()
  } catch {
    throw Error(unavailable)
  }
  if (contents === 'VouchForge devnet paused ' + expected + '\n')
    throw Error('Signing is paused by the test site. Do not retry until it is re-enabled.')
  if (contents !== 'VouchForge devnet enabled ' + expected + '\n')
    throw Error('Signing is paused: the page does not match the current release. Reload the test site.')
}
