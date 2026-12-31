import type { Receipt } from './devnet.js';
import { Buffer } from 'buffer';
import bs58 from 'bs58';
import { PublicKey } from '@solana/web3.js';

const prefix = 'vouchforge.devnet.v1/';
const legacyPrefix = 'pactlaunch.devnet.v1/';
export const changeEvent = 'vouchforge:receipt';
export async function hashMessage(bytes: Uint8Array) {
  return Buffer.from(await crypto.subtle.digest('SHA-256', Uint8Array.from(bytes))).toString('hex');
}
export function signatureText(s: string) {
  if (typeof s !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(s) || bs58.decode(s).length !== 64)
    throw Error('Enter a complete Solana transaction signature.');
  return s;
}

function checked(x: Receipt, signature: string) {
  const address = (value: string) =>
    typeof value === 'string' && value.length <= 44 && new PublicKey(value).toBase58() === value;
  const natural = (v: number) => Number.isSafeInteger(v) && v >= 0;
  if (
    x.version !== 1 ||
    x.network !== 'devnet' ||
    signatureText(x.signature) !== signature ||
    !['pending', 'confirmed', 'finalized', 'failed', 'expired', 'unresolved'].includes(x.status) ||
    !['launch', 'pump', 'memo', 'vesting', 'claim'].includes(x.intent?.kind) ||
    !address(x.owner) ||
    x.owner !== x.intent.input.owner ||
    !address(x.mint) ||
    !address(x.blockhash) ||
    ((x.intent.kind === 'vesting' || x.intent.kind === 'claim') && !address(x.stream!)) ||
    !natural(x.lastValidBlockHeight) ||
    !natural(x.submittedAt) ||
    !natural(x.feeLamports) ||
    !natural(x.debitLamports) ||
    !/^[0-9a-f]{64}$/.test(x.digest) ||
    !/^[0-9a-f]{64}$/.test(x.messageHash) ||
    typeof x.detail !== 'string'
  )
    throw Error('Invalid devnet receipt. Verify its signature in the explorer.');
  return x;
}

export function listReceipts(): Receipt[] {
  const all: Receipt[] = [];
  const storage = window.localStorage;
  const signatures = new Set<string>();
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    const matched = k && [prefix, legacyPrefix].find((p) => k.startsWith(p));
    if (!k || !matched) continue;
    const s = storage.getItem(k);
    if (!s || s.length > 8192) throw Error('Cannot verify local receipts. Signing paused.');
    const signature = k.slice(matched.length);
    if (signatures.has(signature)) throw Error('Duplicate local receipts. Signing paused.');
    signatures.add(signature);
    all.push(checked(JSON.parse(s), signature));
  }
  return all.sort((a, b) => b.submittedAt - a.submittedAt);
}

// Store public expectations and a hash only. A signed transaction is never persisted.
// Each signature has its own record so a delayed save of a workspace cannot replace it.
export function saveReceipt(value: Receipt) {
  const s = JSON.stringify(checked(value, value.signature));
  if (s.length > 8192) throw Error('Receipt too large.');
  const storage = window.localStorage;
  const oldKey = legacyPrefix + value.signature;
  const newKey = prefix + value.signature;
  if (storage.getItem(oldKey) !== null && storage.getItem(newKey) !== null)
    throw Error('Duplicate local receipts. Signing paused.');
  const k = storage.getItem(oldKey) !== null ? oldKey : newKey;
  storage.setItem(k, s);
  if (storage.getItem(k) !== s) throw Error('Receipt could not be saved. Signing paused.');
  window.dispatchEvent(new Event(changeEvent));
  window.dispatchEvent(new Event('pactlaunch:receipt'));
  return value;
}

export async function exclusive<T>(owner: string, work: () => Promise<T>) {
  if (!navigator.locks?.request) throw Error('A browser with cross-tab wallet locks is required.');
  return navigator.locks.request(legacyPrefix + owner, { ifAvailable: true }, async (lock) => {
    if (!lock) throw Error('This wallet has a task in another tab. Wait and review its receipt.');
    return work();
  });
}
