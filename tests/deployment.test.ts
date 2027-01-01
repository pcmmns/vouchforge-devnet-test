import test from 'node:test'
import assert from 'node:assert/strict'
import { checkSigningRelease, signingPolicyPath } from '../scripts/release'

const official = 'https://pcmmns.github.io/vouchforge-devnet-test/'
const integrity = 'sha384-' + 'a'.repeat(64)
const enabled = 'VouchForge devnet enabled ' + integrity + '\n'
const scriptURL = new URL('../scripts/release.ts', import.meta.url).href

function setup(t: import('node:test').TestContext) {
  const view = {
    location: { href: official },
    isSecureContext: true,
    self: {},
    top: {} as unknown,
  }
  view.top = view.self
  const script = { integrity, src: scriptURL }
  const network = {
    state: enabled,
    age: '0',
    date: new Date().toUTCString(),
    status: 200,
    redirected: false,
    mime: 'text/plain',
    urls: [] as string[],
  }
  const previous = new Map<string, PropertyDescriptor | undefined>()
  function install(k: string, value: unknown) {
    previous.set(k, Object.getOwnPropertyDescriptor(globalThis, k))
    Object.defineProperty(globalThis, k, { configurable: true, value })
  }
  t.after(() => {
    for (const [name, old] of previous) {
      if (old) Object.defineProperty(globalThis, name, old)
      else Reflect.deleteProperty(globalThis, name)
    }
  })
  install('window', view)
  install('document', { querySelector: () => script })
  const serviceWorker = { controller: null as object | null }
  install('navigator', { serviceWorker })
  install('fetch', async (url: URL, options: RequestInit) => {
    assert.equal(options.mode, 'same-origin')
    assert.equal(options.cache, 'no-store')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    network.urls.push(url.href)
    return {
      ...network,
      url: url.href,
      headers: new Headers({ age: network.age, date: network.date, 'content-type': network.mime }),
      text: async () => network.state,
    }
  })
  return { view, script, network, serviceWorker }
}

test('each devnet guard requires a fresh policy bound to the built entry and host', async (t) => {
  const { view, network } = setup(t)
  view.location.href = official + '?mint=sample'
  await checkSigningRelease()
  await checkSigningRelease()
  assert.equal(new Set(network.urls).size, 2)
  for (const url of network.urls)
    assert.match(
      url,
      /^https:\/\/pcmmns\.github\.io\/vouchforge-devnet-test\/policy\/(?:[0-9]|1[0-5])\/signing-policy\.txt\?check=/,
    )
  view.location.href = 'http://127.0.0.1:4173/'
  await checkSigningRelease()
  assert.match(
    network.urls.at(-1) || '',
    /^http:\/\/127\.0\.0\.1:4173\/policy\/(?:[0-9]|1[0-5])\/signing-policy\.txt\?check=/,
  )
})

test('policy paths rotate each minute without reuse within the Pages cache lifetime', () => {
  const paths = Array.from({ length: 16 }, (_, minute) => signingPolicyPath(minute * 60_000))
  assert.equal(new Set(paths).size, 16)
  assert.equal(signingPolicyPath(16 * 60_000), paths[0])
})

test('frames, unrelated Pages projects, remote previews and unknown service workers cannot sign', async (t) => {
  const { view, network, serviceWorker } = setup(t)
  for (const href of [
    'http://pcmmns.github.io/VouchForge/',
    'https://pcmmns.github.io/other-project/',
    'https://pcmmns.github.io/VouchForge/',
    'https://mugsy101.github.io/VouchForge/',
    'https://pcmmns.github.io.example.org/VouchForge/',
    'https://example.org/',
    'http://localhost.example.org/',
  ]) {
    view.location.href = href
    await assert.rejects(checkSigningRelease)
  }
  view.location.href = official
  view.top = {}
  await assert.rejects(checkSigningRelease)
  view.top = view.self
  view.isSecureContext = false
  await assert.rejects(checkSigningRelease)
  view.isSecureContext = true
  serviceWorker.controller = {}
  await assert.rejects(checkSigningRelease)
  assert.deepEqual(network.urls, [])
})

test('pauses, stale builds, redirects and invalid release responses fail closed', async (t) => {
  const { script, network } = setup(t)
  for (const state of [
    enabled.replace('enabled', 'paused'),
    enabled.replace('devnet', 'mainnet'),
    enabled.replace(integrity, integrity.toUpperCase()),
    '',
    enabled + 'junk',
  ]) {
    network.state = state
    await assert.rejects(checkSigningRelease)
  }
  network.state = enabled
  network.age = '60'
  await checkSigningRelease()
  network.age = '0'
  for (const change of [
    { status: 404 },
    { mime: 'text/html' },
    { redirected: true },
    { age: '61' },
    { age: '-1' },
    { age: 'invalid' },
    { date: 'invalid' },
    { date: new Date(Date.now() - 120000).toUTCString() },
  ]) {
    const previous = { ...network }
    Object.assign(network, change)
    await assert.rejects(checkSigningRelease)
    Object.assign(network, previous)
  }
  script.src = 'https://unrelated.example/entry.js'
  await assert.rejects(checkSigningRelease)
  script.src = scriptURL
  script.integrity = ''
  await assert.rejects(checkSigningRelease)
})

test('signing policy failures explain whether the entry, response, clock or policy failed', async (t) => {
  const { script, network } = setup(t)
  script.src = 'https://unrelated.example/entry.js'
  await assert.rejects(checkSigningRelease, /page and its loaded code do not match/)
  script.src = scriptURL
  network.status = 404
  await assert.rejects(checkSigningRelease, /could not check its release policy/)
  network.status = 200
  network.age = '61'
  await assert.rejects(checkSigningRelease, /old cached policy/)
  network.age = '0'
  network.date = new Date(Date.now() - 120000).toUTCString()
  await assert.rejects(checkSigningRelease, /device time/)
  network.date = new Date().toUTCString()
  network.state = enabled.replace('enabled', 'paused')
  await assert.rejects(checkSigningRelease, /paused by the test site/)
  network.state = enabled.replace(integrity, integrity.toUpperCase())
  await assert.rejects(checkSigningRelease, /page does not match the current release/)
})
