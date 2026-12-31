import { Keypair, PublicKey, Transaction } from '@solana/web3.js';
import { simulatePumpDevnet } from './types/pump.mjs';

const endpoint = 'https://api.devnet.solana.com';
let id = 0;
async function rpc(method, params = []) {
  const requestId = ++id;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw Error(`${method}: devnet returned HTTP ${response.status}`);
  const result = await response.json();
  if (result.jsonrpc !== '2.0' || result.id !== requestId || result.error || !('result' in result))
    throw Error(`${method}: ${result.error?.message || 'invalid RPC response'}`);
  return result.result;
}

if (await rpc('getGenesisHash') !== 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG')
  throw Error('Wrong network; this check only supports Solana devnet.');

// Simulation does not sign, submit, or debit the selected public devnet account.
// Find recent public fee payers without relying on rate-limited getLargestAccounts.
const recent = await rpc('getSignaturesForAddress', [
  '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',
  { commitment: 'confirmed', limit: 10 },
]);
let owner;
for (const { signature } of recent) {
  const record = await rpc('getTransaction', [
    signature, { commitment: 'confirmed', encoding: 'json', maxSupportedTransactionVersion: 0 },
  ]);
  const address = record?.transaction?.message?.accountKeys?.[0];
  if (typeof address !== 'string' || !PublicKey.isOnCurve(new PublicKey(address))) continue;
  const account = (await rpc('getAccountInfo', [address, { commitment: 'confirmed', encoding: 'base64' }])).value;
  if (account && !account.executable && account.owner === '11111111111111111111111111111111' &&
      account.lamports >= 100_000_000) {
    owner = address;
    break;
  }
}
if (!owner) throw Error('No funded public devnet system wallet found for unsigned simulation.');
const mint = Keypair.generate().publicKey.toBase58();

const quote = await simulatePumpDevnet({
  name: 'VouchForge devnet test',
  symbol: 'VFTEST',
  uri: 'https://example.org/vouchforge-devnet-test.json',
  mint,
  owner,
});
const transaction = Transaction.from(Buffer.from(quote.base64, 'base64'));
if (quote.network !== 'devnet' || quote.mint !== mint || quote.owner !== owner ||
    transaction.signatures.length !== 2 || transaction.signatures.some(({ signature }) => signature !== null))
  throw Error('Unexpected unsigned Pump simulation result.');
console.log(`Unsigned Pump create simulated. Estimated debit: ${quote.estimatedDebitLamports} test lamports.`);
console.log('No wallet was connected, no funds were spent, and no token transaction was signed or submitted.');
