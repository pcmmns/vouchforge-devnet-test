import test from 'node:test'
import assert from 'node:assert/strict'
import { checkLaunchReadiness } from '../scripts/check-launch-readiness.mjs'

function fakeFetch({ oldWorker = false, missingMint = false } = {}) {
  return async (url, init) => {
    if (url === 'https://pcmmns.github.io/vouchforge-devnet-test/')
      return new Response('https://vouchforge-pictures.peyton-cummins.workers.dev')
    if (url.endsWith('/upload') && init.method === 'OPTIONS')
      return new Response(null, {
        status: 204,
        headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' },
      })
    if (url.endsWith('/upload')) return new Response('', { status: oldWorker ? 400 : 415 })
    if (url.includes('/m/')) return new Response('', { status: 404 })
    if (url === 'https://api.devnet.solana.com') {
      const { method } = JSON.parse(init.body)
      let result
      if (method === 'getGenesisHash') result = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG'
      else if (method === 'getAccountInfo')
        result = {
              value: missingMint
                ? null
                : {
                    owner: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
                    data: { parsed: { type: 'mint' } },
                  },
            }
      else if (method === 'getSignaturesForAddress') result = [{ signature: 'test-signature', err: null }]
      else if (method === 'getTransaction')
        result = {
          slot: 123,
          meta: { err: null },
          transaction: {
            message: {
              accountKeys: [{ pubkey: '5dtwHvTo2BkD9XUKY9RGeG9NWtecdBvTx7EWkcS8yRb1' }],
              instructions: [{ programId: '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P' }],
            },
          },
        }
      else throw Error(`Unexpected RPC method: ${method}`)
      return Response.json({ jsonrpc: '2.0', id: 1, result })
    }
    throw Error(`Unexpected request: ${url}`)
  }
}

test('launch readiness checks pass only when public services and mint respond as expected', async () => {
  const messages = []
  assert.equal(await checkLaunchReadiness(fakeFetch(), (message) => messages.push(message)), 0)
  assert.equal(messages.length, 6)
  assert.ok(messages.every((message) => message.startsWith('PASS ')))
})

test('launch readiness reports an outdated Worker and missing mint independently', async () => {
  const messages = []
  assert.equal(
    await checkLaunchReadiness(fakeFetch({ oldWorker: true, missingMint: true }), (message) =>
      messages.push(message),
    ),
    2,
  )
  assert.ok(messages.some((message) => /FAIL Picture Worker version:.*update Worker/.test(message)))
  assert.ok(messages.some((message) => /FAIL Solana devnet mint:.*not present/.test(message)))
})

test('invalid mint addresses are rejected before contacting services', async () => {
  await assert.rejects(checkLaunchReadiness(fakeFetch(), () => {}, 'bad/mint'), /Invalid mint/)
})
