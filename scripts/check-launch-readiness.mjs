import { pathToFileURL } from 'node:url'

const site = 'https://pcmmns.github.io/vouchforge-devnet-test/'
const worker = 'https://vouchforge-pictures.peyton-cummins.workers.dev'
const rpc = 'https://api.devnet.solana.com'
const defaultMint = '5dtwHvTo2BkD9XUKY9RGeG9NWtecdBvTx7EWkcS8yRb1'
const genesis = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG'

async function request(fetcher, url, init = {}) {
  return fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(20000) })
}

export async function checkLaunchReadiness(fetcher = fetch, log = console.log, mint = defaultMint) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) throw Error('Invalid mint address.')
  let failures = 0
  async function check(name, run) {
    try {
      log(`PASS ${name}: ${await run()}`)
    } catch (error) {
      failures++
      log(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  const expect = (condition, message) => {
    if (!condition) throw Error(message)
  }
  const solana = async (method, params) => {
    const response = await request(fetcher, rpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    })
    expect(response.ok, `RPC returned HTTP ${response.status}`)
    const body = await response.json()
    expect(body.jsonrpc === '2.0' && body.id === 1 && !body.error, `RPC ${method} failed`)
    return body.result
  }

  await check('Preview site', async () => {
    const response = await request(fetcher, site)
    expect(response.ok, `HTTP ${response.status}`)
    const html = await response.text()
    expect(html.includes(worker), 'Worker origin is missing from the deployed site policy')
    return 'site is reachable and allows the configured picture service'
  })
  await check('Picture service CORS', async () => {
    const response = await request(fetcher, `${worker}/upload`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://pcmmns.github.io',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
      },
    })
    expect(response.status === 204, `expected HTTP 204, received ${response.status}`)
    expect(response.headers.get('access-control-allow-origin') === '*', 'CORS header is missing')
    expect(
      /content-type/i.test(response.headers.get('access-control-allow-headers') ?? ''),
      'CORS does not allow Content-Type',
    )
    return 'preflight accepted'
  })
  await check('Picture service storage', async () => {
    const response = await request(fetcher, `${worker}/m/00000000000000000000000000000000`)
    expect(response.status === 404, `expected HTTP 404, received ${response.status}`)
    return 'KV lookup completed'
  })
  await check('Picture Worker version', async () => {
    const response = await request(fetcher, `${worker}/upload`, {
      method: 'POST',
      headers: { Origin: 'https://pcmmns.github.io', 'Content-Type': 'text/plain' },
      body: '{}',
    })
    expect(response.status === 415, `expected HTTP 415, received ${response.status}; update Worker code`)
    return 'JSON-only upload guard is deployed'
  })
  await check('Solana devnet mint', async () => {
    expect((await solana('getGenesisHash', [])) === genesis, 'unexpected network')
    const result = await solana('getAccountInfo', [mint, { encoding: 'jsonParsed', commitment: 'confirmed' }])
    expect(result?.value, 'mint account is not present on devnet')
    expect(
      result.value.owner === 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
      'mint is not owned by the Token-2022 program',
    )
    expect(result.value.data?.parsed?.type === 'mint', 'account is not a parsed token mint')
    return `${mint} exists on devnet; this does not verify its launch transaction`
  })
  await check('Pump launch transaction', async () => {
    const signatures = await solana('getSignaturesForAddress', [mint, { limit: 20, commitment: 'confirmed' }])
    expect(Array.isArray(signatures) && signatures.length, 'no transaction history was returned')
    for (const entry of signatures) {
      if (entry.err) continue
      const tx = await solana('getTransaction', [
        entry.signature,
        { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 0 },
      ])
      const message = tx?.transaction?.message
      const keys = message?.accountKeys ?? []
      const instructions = message?.instructions ?? []
      if (
        tx?.meta?.err === null &&
        keys.some((key) => (typeof key === 'string' ? key : key.pubkey) === mint) &&
        instructions.some((instruction) => instruction.programId === '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P')
      )
        return `confirmed successful Pump transaction ${entry.signature} at slot ${tx.slot}; wallet and creation still require review`
    }
    throw Error('no successful Pump transaction found in recent mint history')
  })
  return failures
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = (await checkLaunchReadiness(fetch, console.log, process.env.CHECK_MINT || defaultMint)) ? 1 : 0
}
