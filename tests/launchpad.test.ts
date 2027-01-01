import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Page, { entryView } from '../app/page'
import { studioDraft } from '../app/studio'
import { tokenInput } from '../app/launchpad'
import { initial } from '../lib/book'
import { PACT, USDC } from '../lib/feeds'
import { currentPhantomAddress, watchSigner } from '../scripts/wallet-readiness'

test('launchpad starts with a token draft and a clear devnet notice, without a scanner', () => {
  assert.equal(entryView('').view, 'Launchpad')
  assert.equal(entryView('?report=disclosures').view, 'Launchpad')
  assert.deepEqual(entryView('?proof=' + USDC), { view: 'Proof', proof: USDC })
  const html = renderToStaticMarkup(createElement(Page))
  assert.match(html, /Launch your token/)
  assert.match(html, /Solana devnet/)
  assert.match(html, /Launch on devnet/)
  assert.match(html, /Connect Phantom/)
  assert.match(html, /Token name/)
  assert.match(html, /Ticker/)
  assert.match(html, /Advanced/)
  assert.match(html, /Mainnet launches are not available yet/)
  // Everything else stays out of the way until Advanced is opened.
  assert.doesNotMatch(html, /Research|Vesting|Commitments/)
  assert.doesNotMatch(html, /PactLaunch|\$PACT/i)
  assert.doesNotMatch(
    html,
    /RugCheck|PactCheck|Creator history flagged|Solana mint address|Checking sources/i,
  )
})

test('a direct mint link takes precedence over the start page, and only PACT has disclosures', () => {
  assert.equal(entryView('?view=studio').view, 'Launch studio')
  assert.equal(entryView('?view=vesting').view, 'PactLock')
  assert.equal(entryView('?view=research').view, 'Overview')
  assert.equal(entryView('?view=other').view, 'Launchpad')
  assert.equal(entryView('?mint=invalid').invalid, 'invalid')
  assert.equal(entryView('?mint=' + PACT).view, 'Overview')
  const pact = entryView('?mint=' + PACT + '&report=disclosures')
  assert.equal(pact.view, 'PactCheck')
  assert.equal(pact.disclosures, true)
  const other = entryView('?view=studio&mint=' + USDC + '&report=disclosures')
  assert.equal(other.mint, USDC)
  assert.equal(other.view, 'Overview')
  assert.equal(other.disclosures, false)
})

test('starting from the homepage creates a new draft, while My drafts reopens the last save', () => {
  const old = { ...studioDraft(initial), id: 'saved', name: 'Old token', symbol: 'OLD', supply: '55' }
  const book = { ...initial, drafts: [old] }
  const fresh = studioDraft(book, { name: 'Test token', symbol: 'TEST' })
  assert.equal(fresh.id, '')
  assert.equal(fresh.name, 'Test token')
  assert.equal(fresh.symbol, 'TEST')
  assert.equal(fresh.supply, studioDraft(initial).supply)
  assert.deepEqual(studioDraft(book, { name: '', symbol: '' }), studioDraft(initial))
  assert.equal(studioDraft(book).id, 'saved')
  assert.equal(book.drafts[0].supply, '55')
  assert.equal(book.drafts[0].name, 'Old token')
  const connected = studioDraft(book, { name: 'New', symbol: 'NEW', wallet: 'connected-address' })
  assert.equal(connected.wallet, 'connected-address')
  assert.equal(book.drafts[0].wallet, old.wallet)
})

test('one-screen launch normalises the token and rejects input Pump would refuse', () => {
  assert.deepEqual(tokenInput('  My coin ', ' $test '), { name: 'My coin', symbol: 'TEST', error: '' })
  assert.match(tokenInput('', 'TEST').error, /name/)
  assert.match(tokenInput('é'.repeat(17), 'TEST').error, /32 bytes/)
  assert.match(tokenInput('Coin\u200bname', 'TEST').error, /control characters/)
  assert.match(tokenInput('Coin', 'A').error, /ticker/)
  assert.match(tokenInput('Coin', 'TOO-LONG').error, /ticker/)
})

test('wallet changes invalidate connection state and listeners can be removed', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const listeners = new Map<string, () => void>()
  const provider = {
    isPhantom: true,
    publicKey: { toBase58: () => 'connected-address' },
    on: (event: string, fn: () => void) => listeners.set(event, fn),
    removeListener: (event: string) => listeners.delete(event),
  }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { phantom: { solana: provider } } })
  try {
    assert.equal(currentPhantomAddress(), 'connected-address')
    let changes = 0
    const stop = watchSigner(() => changes++)
    listeners.get('accountChanged')?.()
    listeners.get('disconnect')?.()
    assert.equal(changes, 2)
    stop()
    assert.equal(listeners.size, 0)
    provider.isPhantom = false
    assert.equal(currentPhantomAddress(), undefined)
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})
