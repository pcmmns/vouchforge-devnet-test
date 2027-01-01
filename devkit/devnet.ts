import { Buffer } from 'buffer';
import { assertVestingExtensions, launchAddresses, verifyLaunch, type LaunchIntent } from './mint-guard.js';
import { exclusive, hashMessage, listReceipts, saveReceipt, signatureText } from './journal.js';
import { assertDevnet as checkDevnet, rpc } from './rpc.js';
import {
  buildPumpCreateInstruction,
  pumpCurvePda,
  pumpProgramId,
  pumpTokenProgramId,
  pumpSupply,
  readPumpFacts,
  verifyPumpCreate,
} from './pump.js';
export interface PumpFacts {
  mint: string;
  name: string;
  symbol: string;
  uri: string;
  supply: string;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  metadataAuthority: string | null;
  creator: string;
  creatorPercent: number;
  curvePercent: number;
  /** Share of the curve's sale allocation already bought, 0–100. */
  progress: number;
  complete: boolean;
}
export function receipts(): Receipt[] {
  return listReceipts();
}
import bs58 from 'bs58';
import {
  ComputeBudgetProgram,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  Keypair,
  type AccountInfo,
} from '@solana/web3.js';
import {
  AuthorityType,
  ExtensionType,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMetadataPointerInstruction,
  createInitializeMint2Instruction,
  createMintToCheckedInstruction,
  createSetAuthorityInstruction,
  getAccountLen,
  getAssociatedTokenAddressSync,
  getMintLen,
  unpackAccount,
  unpackMint,
} from '@solana/spl-token';
import {
  createInitializeInstruction,
  createUpdateAuthorityInstruction,
  pack,
} from '@solana/spl-token-metadata';
import {
  streamV2,
  verifyFunding,
  verifyCustody,
  readStream,
  withdrawV2,
  streamMint,
  attestStreamflow,
  type Stream,
} from './stream.js';
import { display, schedule, units, type Schedule } from './schedule.js';
export { vest, type Schedule } from './schedule.js';

export interface Launch {
  owner: string;
  name: string;
  symbol: string;
  supply: string;
  decimals: number;
  commitment: string;
  uri?: string;
  /** Classic SPL stores the name and symbol in the public memo only. */
  classic?: boolean;
}

export interface Memo {
  owner: string;
  mint: string;
  commitment: string;
}
export interface Vesting extends Schedule {
  owner: string;
  mint: string;
  recipient: string;
}
export type Operation = 'launch' | 'pump' | 'memo' | 'vesting' | 'claim';
export type Intent =
  | { kind: 'launch'; input: Launch }
  | { kind: 'pump'; input: { owner: string; mint: string; name: string; symbol: string; uri: string } }
  | { kind: 'memo'; input: Memo }
  | { kind: 'vesting'; input: Vesting; nonce: number }
  | { kind: 'claim'; input: { owner: string; stream: string; amount: string }; previous: string; fee: string };
export type Outcome = 'pending' | 'confirmed' | 'finalized' | 'failed' | 'expired' | 'unresolved';
export interface Receipt {
  version: 1;
  network: 'devnet';
  signature: string;
  owner: string;
  mint: string;
  stream?: string;
  intent: Intent;
  digest: string;
  messageHash: string;
  blockhash: string;
  lastValidBlockHeight: number;
  feeLamports: number;
  debitLamports: number;
  tokenDebit?: string;
  submittedAt: number;
  status: Outcome;
  detail: string;
  slot?: number;
}
export type Guard = () => Promise<void>;
export type Approval = { digest: string; guard: Guard; current: () => boolean };
export interface StreamView {
  mint: string;
  recipient: string;
  sender: string;
  stream: string;
  decimals: number;
  total: string;
  withdrawn: string;
  remaining: string;
  available: string;
  closed: boolean;
  first: string;
  end: string;
  slot: number;
}
export interface Preview {
  readonly kind: Operation;
  readonly program: string;
  readonly recipient?: string;
  readonly amount?: string;
  readonly feeTokens?: string;
  readonly first?: string;
  readonly end?: string;
  readonly limitLamports: number;
  readonly mintProgram?: string;
  readonly streamInfo?: StreamView;
  readonly owner: string;
  readonly mint: string;
  readonly base64: string;
  readonly lastValidBlockHeight: number;
  readonly feeLamports: number;
  /** Known account rent paid directly by the launch instruction. */
  readonly rentLamports: number;
  /** Net SOL debit observed in simulation, including fees, rent and protocol costs. */
  readonly estimatedDebitLamports: number;
  /** Total token debit including Streamflow fees, set only for vesting. */
  readonly tokenDebit?: string;
  readonly stream?: string;
  readonly tokenMetadata?: { readonly name: string; readonly symbol: string; readonly uri: string };
  readonly explorer: string;
}

const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const explorer = (id: string, type = 'address') => `https://explorer.solana.com/${type}/${id}?cluster=devnet`;
const confirmed = { commitment: 'confirmed' };
const encoding = { encoding: 'base64' };
type RpcAccount = { owner: string; executable: boolean; lamports: number; data: [string, string] };
type Value<T> = { value: T };

export async function assertDevnet(): Promise<void> {
  await checkDevnet();
}

function natural(n: number): number {
  if (!Number.isSafeInteger(n) || n < 0) throw Error('Invalid or expired devnet quote. Refresh the preview.');
  return n;
}

function key(address: string, wallet = false) {
  try {
    const k = new PublicKey(address);
    if (k.toBase58() !== address || k.equals(PublicKey.default) || (wallet && !PublicKey.isOnCurve(k)))
      throw Error();
    return k;
  } catch {
    throw Error(wallet ? 'Use a valid Solana wallet address.' : 'Use a valid Solana mint address.');
  }
}

function label(value: string, max: number, field: string) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value !== value.trim() ||
    /[\p{Cc}\p{Cf}\p{Cs}]/u.test(value) ||
    Buffer.byteLength(value, 'utf8') > max
  )
    throw Error(`${field} must be 1–${max} UTF-8 bytes, without control characters or outer spaces.`);
  return value;
}

function account(raw: RpcAccount | null): AccountInfo<Buffer> {
  if (!raw || raw.executable || raw.data?.[1] !== 'base64')
    throw Error('Account missing or invalid on devnet.');
  return { ...raw, owner: new PublicKey(raw.owner), data: Buffer.from(raw.data[0], 'base64') };
}

async function mintInfo(mint: PublicKey) {
  const result = await rpc<Value<RpcAccount | null>>('getAccountInfo', [mint, { ...confirmed, ...encoding }]);
  const info = account(result.value);
  if (![TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].some((k) => k.equals(info.owner)))
    throw Error('This address is not a Solana token mint on devnet.');
  const token = unpackMint(mint, info, info.owner);
  if (!token.isInitialized) throw Error('This devnet mint is uninitialized.');
  return { ...token, program: info.owner };
}

function memo(owner: PublicKey, mint: PublicKey, statement: string, project?: string) {
  return new TransactionInstruction({
    programId: MEMO,
    keys: [{ pubkey: owner, isSigner: true, isWritable: false }],
    data: Buffer.from(
      JSON.stringify({ app: 'VouchForge', cluster: 'devnet', mint: mint.toString(), project, statement }),
    ),
  });
}

/** The instructions that act, without fee settings. Those are covered by the message hash and fee limit. */
function actions(tx: Transaction) {
  return new Transaction({ feePayer: tx.feePayer, recentBlockhash: tx.recentBlockhash }).add(
    ...tx.instructions.filter((ix) => !ix.programId.equals(ComputeBudgetProgram.programId)),
  );
}

type LockQuote = Stream & { decimals: number };
type State = {
  intent: Intent;
  lock?: LockQuote;
  launch?: LaunchIntent;
  pump?: { mintSigner: Keypair; curve: PublicKey; curveToken: PublicKey };
  info?: StreamView;
};
const previews = new WeakMap<Preview, State>();
const cap = { launch: 20_000_000, pump: 50_000_000, memo: 50_000, vesting: 50_000_000, claim: 50_000 };

/** Compare actual simulated owner debits against the quote before requesting a signature. */
async function simulate(owner: PublicKey, base64: string, state: State, fee: number) {
  const { lock, launch, pump } = state;
  if (natural(fee) > 50_000) throw Error('Network fee exceeds the devnet limit.');
  const addresses = [owner.toBase58()];
  const claim = state.intent.kind === 'claim';
  if (pump) {
    if (state.intent.kind !== 'pump') throw Error('Unexpected Pump launch state.');
    addresses.push(
      state.intent.input.mint,
      pump.curve.toBase58(),
      pump.curveToken.toBase58(),
    );
  }
  if (lock)
    addresses.push(
      ...(claim
        ? [lock.recipientAta, lock.stream, lock.escrow, lock.treasuryAta]
        : [lock.ata, lock.stream, lock.escrow, lock.recipientAta, lock.treasuryAta]
      ).map((k) => k.toBase58()),
    );
  const before = await rpc<Value<(RpcAccount | null)[]> & { context: { slot: number } }>(
    'getMultipleAccounts',
    [addresses, { ...confirmed, ...encoding }],
  );
  const payer = before.value[0];
  if (before.value.length !== addresses.length)
    throw Error('Devnet returned an incomplete account snapshot.');
  if (!payer || !payer.lamports) throw Error('Fund this wallet with test SOL on Solana devnet first.');
  if (payer.owner !== SystemProgram.programId.toBase58())
    throw Error('Use a system wallet as the devnet payer.');
  if (pump && (before.value[1] || before.value[2] || before.value[3]))
    throw Error('The Pump mint, curve or curve token account already exists on devnet.');
  const tokenBalance = (raw: RpcAccount | null) => {
    if (!lock) return 0n;
    if (!raw) throw Error('No associated token account for this wallet and devnet mint.');
    const info = unpackAccount(claim ? lock.recipientAta : lock.ata, account(raw), lock.program);
    if (
      !info.owner.equals(owner) ||
      info.isFrozen ||
      !info.isInitialized ||
      info.isNative ||
      !info.mint.equals(lock.mint) ||
      info.delegate ||
      info.delegatedAmount ||
      info.closeAuthority
    )
      throw Error('Associated token account unavailable or frozen.');
    return info.amount;
  };
  const balance = tokenBalance(before.value[1]);
  if (lock && !claim && balance < lock.terms.raw + lock.terms.raw / 200n)
    throw Error(
      'Insufficient devnet tokens in this wallet including the fee. Maximum principal ' +
        display((balance * 200n + 199n) / 201n, lock.decimals) +
        '.',
    );
  const { value } = await rpc<Value<{ err: unknown; accounts: (RpcAccount | null)[] }>>('simulateTransaction', [
    base64,
    {
      ...confirmed,
      ...encoding,
      sigVerify: false,
      minContextSlot: natural(before.context.slot),
      accounts: { ...encoding, addresses: launch ? [...addresses, ...launchAddresses(launch)] : addresses },
    },
  ]);
  if (value.err !== null) {
    const detail = JSON.stringify(value.err)?.slice(0, 140);
    throw Error(`Devnet simulation failed (${detail}). Check test balances, fees and program availability.`);
  }
  const after = value.accounts?.[0];
  if (!after) throw Error('Devnet did not return simulated balances.');
  const estimatedDebitLamports = natural(natural(payer.lamports) - natural(after.lamports));
  if (estimatedDebitLamports > cap[state.intent.kind] || estimatedDebitLamports < fee)
    throw Error('SOL cost outside the approved devnet limit.');
  if (launch)
    verifyLaunch(
      launch,
      actions(Transaction.from(Buffer.from(base64, 'base64'))),
      account(value.accounts[1]),
      account(value.accounts[2]),
    );
  if (pump) {
    if (state.intent.kind !== 'pump' || value.accounts?.length !== 4 ||
        !value.accounts[1] || !value.accounts[2] || !value.accounts[3])
      throw Error('Devnet simulation did not return all Pump launch accounts.');
    await verifyPumpCreate(
      state.intent.input,
      Transaction.from(Buffer.from(base64, 'base64')),
      account(value.accounts[1]),
      account(value.accounts[2]),
      account(value.accounts[3]),
    );
  }
  if (!lock) return { estimatedDebitLamports };
  const opt = (a: RpcAccount | null) => (a ? account(a) : null);
  const a = value.accounts;
  if (state.intent.kind === 'claim') {
    const prev = verifyCustody(lock, account(before.value[2]), opt(before.value[3]));
    const next = verifyCustody(lock, account(a[2]), opt(a[3]));
    const amount = units(state.intent.input.amount, lock.decimals);
    const treasury = (raw: RpcAccount | null) => {
      if (!raw) return 0n;
      const ata = unpackAccount(lock.treasuryAta, account(raw), lock.program);
      if (!ata.mint.equals(lock.mint) || !ata.owner.equals(lock.instruction.keys[6].pubkey) || ata.isFrozen)
        throw Error('Invalid fee destination.');
      return ata.amount;
    };
    if (
      prev.withdrawn.toString() !== state.intent.previous ||
      next.withdrawn - prev.withdrawn !== amount ||
      tokenBalance(a[1]) - balance !== amount ||
      estimatedDebitLamports !== fee ||
      next.feeWithdrawn - prev.feeWithdrawn !== treasury(a[4]) - treasury(before.value[4]) ||
      next.feeWithdrawn < prev.feeWithdrawn
    )
      throw Error('The simulated claim or fee changed. Review the stream again.');
    // The protocol can settle more of its already prepaid fee as time advances.
    // The sender paid it at creation. Neither signer SOL nor recipient credit may vary.
    const remainingFee = prev.fee - prev.feeWithdrawn;
    if (state.intent.fee !== '' && state.intent.fee !== remainingFee.toString())
      throw Error('Remaining escrow fee changed.');
    state.intent.fee = remainingFee.toString();
    return { estimatedDebitLamports, feeTokens: display(remainingFee, lock.decimals) };
  }
  if (before.value[2] || before.value[3]) throw Error('This stream or escrow is already in use.');
  const debit = balance - tokenBalance(a[1]);
  const rent = (len: number) =>
    rpc<number>('getMinimumBalanceForRentExemption', [len, confirmed]).then(natural);
  const [metadata, escrow, ata] = await Promise.all([
    rent(1104),
    rent(165),
    rent(lock.program.equals(TOKEN_2022_PROGRAM_ID) ? 170 : 165),
  ]);
  const feeTokens = verifyFunding(lock, account(a[2]), account(a[3]), debit, estimatedDebitLamports, {
    before: [opt(before.value[4]), opt(before.value[5])],
    after: [account(a[4]), opt(a[5])],
    networkFee: fee,
    rents: { metadata, escrow, ata },
  });
  return {
    estimatedDebitLamports,
    tokenDebit: display(debit, lock.decimals),
    feeTokens: display(feeTokens, lock.decimals),
  };
}

async function preview(
  state: State,
  owner: PublicKey,
  mint: PublicKey,
  tx: Transaction,
  rentLamports = 0,
): Promise<Preview> {
  const kind = state.intent.kind,
    lock = state.lock;
  const { value } = await rpc<Value<{ blockhash: string; lastValidBlockHeight: number }>>(
    'getLatestBlockhash',
    [confirmed],
  );
  tx.feePayer = owner;
  tx.recentBlockhash = value.blockhash;
  // Phantom adds its own priority fee to an unsigned transaction that has none, changing the
  // approved message. Pump launches already carry the mint signature, so it leaves those alone.
  if (!state.pump)
    tx.add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: Math.min(1_400_000, 200_000 * tx.instructions.length) }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 0 }),
    );
  const signerCount = state.pump ? 2 : 1;
  if (tx.compileMessage().header.numRequiredSignatures !== signerCount)
    throw Error('Unexpected wallet and mint signer count.');
  const message = tx.serializeMessage().toString('base64');
  if (tx.serializeMessage().length + 1 + signerCount * 64 > 1232)
    throw Error('Transaction too large. Shorten the statement or URI.');
  const base64 = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');
  const fee = await rpc<Value<number>>('getFeeForMessage', [message, confirmed]);
  const estimate = await simulate(owner, base64, state, fee.value);
  if (!lock && kind !== 'claim' && kind !== 'pump' &&
      estimate.estimatedDebitLamports !== fee.value + rentLamports)
    throw Error('Unexpected SOL debit. Check rent and the network fee.');
  const result: Preview = Object.freeze({
    kind,
    limitLamports: cap[kind],
    first: lock ? new Date((lock.terms.cliff + lock.terms.period) * 1000).toISOString() : undefined,
    end: lock ? new Date(lock.terms.end * 1000).toISOString() : undefined,
    mint: mint.toBase58(),
    owner: owner.toBase58(),
    base64,
    program:
      lock?.instruction.programId.toBase58() ??
      (kind === 'pump'
        ? pumpProgramId.toBase58()
        : kind === 'memo'
          ? MEMO.toBase58()
          : (state.launch?.classic ? TOKEN_PROGRAM_ID : TOKEN_2022_PROGRAM_ID).toBase58()),
    amount:
      state.intent.kind === 'pump'
        ? display(pumpSupply, 6)
        : state.intent.kind === 'claim' || state.intent.kind === 'vesting'
        ? state.intent.input.amount
        : state.launch?.supply,
    tokenMetadata: state.intent.kind === 'pump'
      ? Object.freeze({ name: state.intent.input.name, symbol: state.intent.input.symbol, uri: state.intent.input.uri })
      : undefined,
    recipient: lock?.recipient.toBase58() ?? state.launch?.owner,
    mintProgram: lock?.program.toBase58(),
    streamInfo: state.info,
    lastValidBlockHeight: natural(value.lastValidBlockHeight),
    feeLamports: natural(fee.value),
    rentLamports,
    ...estimate,
    stream: lock?.stream.toBase58(),
    explorer: explorer((lock?.stream ?? mint).toBase58()),
  });
  previews.set(result, state);
  return result;
}

export async function buildLaunch(input: Launch): Promise<Preview> {
  const owner = key(input.owner, true);
  const name = label(input.name, 32, 'Name');
  const symbol = input.symbol;
  if (typeof symbol !== 'string' || !/^[A-Z0-9]{2,10}$/.test(symbol))
    throw Error('Use 2–10 uppercase letters or digits for the ticker.');
  const { decimals } = input;
  const raw = units(input.supply, decimals);
  const statement = label(input.commitment, 160, 'Commitment');
  const uri = input.uri ?? '';
  const classic = input.classic === true;
  if (uri !== '') {
    if (classic) throw Error('Classic SPL mode does not support a metadata URI.');
    label(uri, 160, 'URI');
    const url = new URL(uri);
    if (url.protocol !== 'https:' || url.username || url.password)
      throw Error('Use a public HTTPS metadata URL.');
  }
  await assertDevnet();
  const program = classic ? TOKEN_PROGRAM_ID : TOKEN_2022_PROGRAM_ID;
  // The wallet is the only signer. This random account seed is public, never a signing key.
  const seed = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('hex');
  const mint = await PublicKey.createWithSeed(owner, seed, program);
  const ata = getAssociatedTokenAddressSync(mint, owner, false, program);
  const space = getMintLen(classic ? [] : [ExtensionType.MetadataPointer]);
  const packedSize = classic
    ? 0
    : pack({ mint, updateAuthority: owner, name, symbol, uri, additionalMetadata: [] }).length;
  const rent = (size: number) =>
    rpc<number>('getMinimumBalanceForRentExemption', [size, confirmed]).then(natural);
  const [lamports, ataRent] = await Promise.all([
    rent(
      classic
        ? space
        : getMintLen([ExtensionType.MetadataPointer], { [ExtensionType.TokenMetadata]: packedSize }),
    ),
    rent(getAccountLen(classic ? [] : [ExtensionType.ImmutableOwner])),
  ]);
  const tx = new Transaction().add(
    SystemProgram.createAccountWithSeed({
      fromPubkey: owner,
      basePubkey: owner,
      seed,
      newAccountPubkey: mint,
      lamports,
      space,
      programId: program,
    }),
  );
  if (!classic) tx.add(createInitializeMetadataPointerInstruction(mint, null, mint, program));
  tx.add(createInitializeMint2Instruction(mint, decimals, owner, null, program));
  if (!classic)
    tx.add(
      createInitializeInstruction({
        programId: program,
        metadata: mint,
        mint,
        mintAuthority: owner,
        updateAuthority: owner,
        name,
        symbol,
        uri,
      }),
      createUpdateAuthorityInstruction({
        programId: program,
        metadata: mint,
        oldAuthority: owner,
        newAuthority: null,
      }),
    );
  tx.add(
    createAssociatedTokenAccountIdempotentInstruction(owner, ata, owner, mint, program),
    createMintToCheckedInstruction(mint, ata, owner, raw, decimals, [], program),
    createSetAuthorityInstruction(mint, owner, AuthorityType.MintTokens, null, [], program),
    memo(owner, mint, statement, classic ? `${name} (${symbol})` : undefined),
  );
  const normalized: Launch = {
    owner: owner.toBase58(),
    name,
    symbol,
    supply: input.supply,
    decimals,
    commitment: statement,
    uri,
    classic,
  };
  return preview(
    { intent: { kind: 'launch', input: normalized }, launch: { ...normalized, mint: mint.toBase58() } },
    owner,
    mint,
    tx,
    lamports + ataRent,
  );
}

export async function buildPumpLaunch(input: {
  owner: string;
  name: string;
  symbol: string;
  uri: string;
}): Promise<Preview> {
  const owner = key(input.owner, true);
  await assertDevnet();
  const mintSigner = Keypair.generate();
  const reviewed = {
    owner: owner.toBase58(),
    mint: mintSigner.publicKey.toBase58(),
    name: input.name,
    symbol: input.symbol,
    uri: input.uri,
  };
  const instruction = await buildPumpCreateInstruction(reviewed);
  const curve = instruction.keys[2].pubkey;
  if (!curve.equals(pumpCurvePda(mintSigner.publicKey)))
    throw Error('Unexpected Pump bonding curve address.');
  const curveToken = instruction.keys[3].pubkey;
  return preview(
    {
      intent: { kind: 'pump', input: reviewed },
      pump: { mintSigner, curve, curveToken },
    },
    owner,
    mintSigner.publicKey,
    new Transaction().add(instruction),
  );
}

/** A memo proves the wallet made a statement. It does not prove creator status. */
export async function buildMemo(input: Memo): Promise<Preview> {
  const owner = key(input.owner, true),
    mint = key(input.mint);
  const statement = label(input.commitment, 160, 'Commitment');
  await assertDevnet();
  await mintInfo(mint);
  return preview(
    {
      intent: {
        kind: 'memo',
        input: { owner: owner.toBase58(), mint: mint.toBase58(), commitment: statement },
      },
    },
    owner,
    mint,
    new Transaction().add(memo(owner, mint, statement)),
  );
}

/** Streamflow V2 metadata PDA avoids a secondary signer. No revocation or transfer rights. */
export async function buildVesting(input: Vesting): Promise<Preview> {
  const owner = key(input.owner, true),
    recipient = key(input.recipient, true),
    mint = key(input.mint);
  const s = schedule(input);
  if (s.start < Math.floor(Date.now() / 1000) + 120)
    throw Error('Start vesting at least two minutes from now.');
  await assertDevnet();
  const token = await mintInfo(mint);
  if (token.decimals !== input.decimals) throw Error(`This mint uses ${token.decimals} decimals.`);
  if (token.freezeAuthority || token.mintAuthority)
    throw Error('Only fixed-supply devnet mints without freeze authority are supported.');
  assertVestingExtensions(token.tlvData);
  if (owner.equals(recipient)) throw Error('Use a separate beneficiary wallet for devnet testing.');
  await attestStreamflow();
  const stream = streamV2(owner, recipient, mint, token.program, s);
  return preview(
    {
      intent: {
        kind: 'vesting',
        input: {
          owner: input.owner,
          mint: input.mint,
          recipient: input.recipient,
          start: input.start,
          cliff: input.cliff,
          end: input.end,
          decimals: input.decimals,
          amount: input.amount,
        },
        nonce: stream.nonce,
      },
      lock: { ...stream, decimals: token.decimals },
    },
    owner,
    mint,
    new Transaction().add(stream.instruction),
  );
}

function fixedMint(mint: PublicKey, raw: RpcAccount | null) {
  const info = account(raw);
  if (!info.owner.equals(TOKEN_PROGRAM_ID) && !info.owner.equals(TOKEN_2022_PROGRAM_ID))
    throw Error('Unsupported token program.');
  const state = unpackMint(mint, info, info.owner);
  if (!state.isInitialized || state.mintAuthority || state.freezeAuthority || state.decimals > 9)
    throw Error('Expected a fixed devnet mint without freeze authority.');
  assertVestingExtensions(state.tlvData);
  return { program: info.owner, decimals: state.decimals };
}
async function loadStream(address: string, minimum = 0) {
  const stream = key(address);
  const first = await accountsAt([address], minimum);
  const metadata = account(first.value[0]),
    mint = streamMint(metadata);
  const root = await accountsAt([mint.toBase58()], first.context.slot);
  const token = fixedMint(mint, root.value[0]);
  const lock = readStream(stream, metadata, token.program);
  const info = await accountsAt([address, lock.escrow.toBase58(), mint.toBase58()], root.context.slot);
  const current = fixedMint(mint, info.value[2]);
  if (!token.program.equals(current.program) || current.decimals !== token.decimals)
    throw Error('The stream mint changed.');
  const verified = verifyCustody(lock, account(info.value[0]), info.value[1] ? account(info.value[1]) : null);
  return { ...verified, decimals: token.decimals, slot: info.context.slot };
}
async function viewOf(lock: Awaited<ReturnType<typeof loadStream>>): Promise<StreamView> {
  const t = lock.terms,
    now = natural(await rpc<number>('getBlockTime', [lock.slot]));
  const matured = t.per * BigInt(Math.min(t.installments, Math.max(0, Math.floor((now - t.cliff) / t.period))));
  const shown = (n: bigint) => display(n, lock.decimals);
  return {
    stream: lock.stream.toBase58(),
    mint: lock.mint.toBase58(),
    recipient: lock.recipient.toBase58(),
    sender: lock.owner.toBase58(),
    decimals: lock.decimals,
    total: shown(t.raw),
    withdrawn: shown(lock.withdrawn),
    remaining: shown(t.raw - lock.withdrawn),
    available: shown(matured > lock.withdrawn ? matured - lock.withdrawn : 0n),
    closed: lock.closed,
    slot: lock.slot,
    first: new Date((t.cliff + t.period) * 1000).toISOString(),
    end: new Date(t.end * 1000).toISOString(),
  };
}
export async function inspectStream(address: string): Promise<StreamView> {
  await assertDevnet();
  return viewOf(await loadStream(address));
}
export async function inspectPump(address: string): Promise<PumpFacts> {
  const mint = key(address);
  await assertDevnet();
  const { value } = await rpc<Value<(RpcAccount | null)[]>>('getMultipleAccounts', [
    [mint.toBase58(), pumpCurvePda(mint).toBase58()],
    { ...confirmed, ...encoding },
  ]);
  const [mintInfo, curveInfo] = value.map((raw) => (raw ? account(raw) : null));
  return readPumpFacts(mint, mintInfo, curveInfo, async (owner) => {
    const held = await rpc<Value<{ pubkey: string; account: RpcAccount }[]>>('getTokenAccountsByOwner', [
      owner.toBase58(),
      { mint: mint.toBase58() },
      { ...confirmed, ...encoding },
    ]);
    return held.value.reduce(
      (sum, x) =>
        sum + unpackAccount(new PublicKey(x.pubkey), account(x.account), TOKEN_2022_PROGRAM_ID).amount,
      0n,
    );
  });
}
export async function buildClaim(input: { stream: string; owner: string; amount: string }): Promise<Preview> {
  const owner = key(input.owner, true);
  await assertDevnet();
  await attestStreamflow();
  const lock = await loadStream(input.stream),
    info = await viewOf(lock);
  const amount = units(input.amount, info.decimals);
  if (!lock.recipient.equals(owner)) throw Error('Connect the recorded beneficiary wallet.');
  if (info.closed || info.available === '0' || amount > units(info.available, info.decimals))
    throw Error('Amount exceeds vested tokens available at finality.');
  const ix = withdrawV2(lock, owner, amount);
  const intent: Intent = {
    kind: 'claim',
    input: { stream: input.stream, owner: input.owner, amount: input.amount },
    previous: lock.withdrawn.toString(),
    fee: '',
  };
  return preview({ intent, lock, info }, owner, lock.mint, new Transaction().add(ix));
}
interface Phantom {
  isPhantom?: boolean;
  publicKey?: PublicKey;
  connect(): Promise<{ publicKey: PublicKey }>;
  signTransaction(transaction: Transaction): Promise<Transaction>;
}

function wallet(): Phantom {
  if (typeof window === 'undefined' || !navigator.userActivation?.isActive)
    throw Error('Use a wallet button in your browser to continue.');
  const provider = (window as Window & { phantom?: { solana?: Phantom } }).phantom?.solana;
  if (!provider?.isPhantom || !provider.signTransaction)
    throw Error('Open this page in a browser with the Phantom wallet extension and select devnet.');
  return provider;
}

/** Call directly from the Connect button. Does not request any transaction. */
export async function connectDevnet(guard: Guard): Promise<string> {
  const provider = wallet();
  await guard();
  const { publicKey } = await provider.connect();
  await assertDevnet();
  if (
    provider.publicKey?.toBase58() !== publicKey.toBase58() ||
    provider !== (window as Window & { phantom?: { solana?: Phantom } }).phantom?.solana
  )
    throw Error('Wallet changed while connecting. Try again.');
  return key(publicKey.toBase58(), true).toBase58();
}

async function freshness(q: Preview, lock?: LockQuote) {
  await assertDevnet();
  if (lock) await attestStreamflow(true);
  const height = natural(await rpc<number>('getBlockHeight', [confirmed]));
  if (
    height + 4 >= q.lastValidBlockHeight ||
    (q.kind === 'vesting' && lock && lock.terms.start < Math.floor(Date.now() / 1000) + 10)
  )
    throw Error('This preview expired. Review a fresh quote before continuing.');
}

const finalized = { commitment: 'finalized' };
type TokenEntry = {
  accountIndex: number;
  mint: string;
  owner: string;
  programId: string;
  uiTokenAmount: { amount: string; decimals: number };
};
type Ledger = {
  slot: number;
  transaction: [string, string];
  meta: {
    err: unknown;
    fee: number;
    preBalances: number[];
    postBalances: number[];
    preTokenBalances: TokenEntry[];
    postTokenBalances: TokenEntry[];
  };
};
function ledger(signature: string) {
  return rpc<Ledger | null>('getTransaction', [
    signature,
    { ...finalized, ...encoding, maxSupportedTransactionVersion: 0 },
  ]);
}
async function history(signature: string) {
  const result = await rpc<Value<({ err: unknown; confirmationStatus: string; slot: number } | null)[]>>(
    'getSignatureStatuses',
    [[signatureText(signature)], { searchTransactionHistory: true }],
  );
  if (!Array.isArray(result?.value) || result.value.length !== 1 || result.value[0] === undefined)
    throw Error('Missing signature status.');
  return result.value[0];
}
async function accountsAt(addresses: string[], slot: number) {
  const res = await rpc<Value<(RpcAccount | null)[]> & { context: { slot: number } }>('getMultipleAccounts', [
    addresses,
    { ...finalized, ...encoding, minContextSlot: natural(slot) },
  ]);
  if (natural(res.context.slot) < slot || res.value.length !== addresses.length)
    throw Error('Stale or incomplete finalized accounts.');
  return res;
}
function signedRecord(signature: string, record: Ledger, expectedError: unknown = null) {
  if (
    record.transaction?.[1] !== 'base64' ||
    JSON.stringify(record.meta?.err) !== JSON.stringify(expectedError) ||
    !natural(record.slot)
  )
    throw Error('Missing or inconsistent finalized transaction.');
  const tx = Transaction.from(Buffer.from(record.transaction[0], 'base64'));
  if (!tx.signature || bs58.encode(tx.signature) !== signature || !tx.verifySignatures() || !tx.feePayer)
    throw Error('Final signature mismatch.');
  return tx;
}
function assertCredit(ok: boolean) {
  if (!ok) throw Error('Finalized transfer or fee differs from the approved transaction. Do not retry.');
}
function tokenDelta(
  record: Ledger,
  tx: Transaction,
  address: string,
  owner: string,
  mint: string,
  decimals: number,
  program: string,
  allowMissingBefore = false,
  allowMissingAfter = false,
) {
  const i = tx.compileMessage().accountKeys.findIndex((x) => x.toBase58() === address);
  const amount = (entries: TokenEntry[], allowMissing: boolean) => {
    const rows = entries.filter((x) => x.accountIndex === i);
    if (i < 0) throw Error('Missing transaction account.');
    if (!rows.length && allowMissing) return 0n;
    const e = rows[0];
    assertCredit(
      rows.length === 1 &&
        e.owner === owner &&
        e.mint === mint &&
        e.programId === program &&
        e.uiTokenAmount.decimals === decimals &&
        /^\d{1,20}$/.test(e.uiTokenAmount.amount),
    );
    return BigInt(e.uiTokenAmount.amount);
  };
  return (
    amount(record.meta.postTokenBalances, allowMissingAfter) -
    amount(record.meta.preTokenBalances, allowMissingBefore)
  );
}
async function verifyFinal(r: Receipt, record: Ledger) {
  const tx = signedRecord(r.signature, record);
  assertCredit(
    tx.feePayer!.toBase58() === r.owner &&
      tx.signatures.length === (r.intent.kind === 'pump' ? 2 : 1) &&
      tx.recentBlockhash === r.blockhash &&
      (await hashMessage(tx.serializeMessage())) === r.messageHash &&
      natural(record.meta.fee) === r.feeLamports &&
      natural(record.meta.preBalances[0]) - natural(record.meta.postBalances[0]) === r.debitLamports &&
      r.debitLamports <= cap[r.intent.kind],
  );
  const intent = r.intent;
  if (intent.kind === 'launch') {
    const launch = { ...intent.input, mint: r.mint };
    const ids = launchAddresses(launch);
    const program = (launch.classic ? TOKEN_PROGRAM_ID : TOKEN_2022_PROGRAM_ID).toBase58();
    assertCredit(
      tokenDelta(record, tx, ids[1], r.owner, r.mint, launch.decimals, program, true) ===
        units(launch.supply, launch.decimals),
    );
    const { value } = await accountsAt(ids, record.slot);
    verifyLaunch(launch, actions(tx), account(value[0]), account(value[1]), 'finalized');
  } else if (intent.kind === 'pump') {
    const mint = key(r.mint);
    assertCredit(intent.input.mint === r.mint && intent.input.owner === r.owner);
    const curve = pumpCurvePda(mint);
    const ix = await buildPumpCreateInstruction(intent.input);
    const curveToken = ix.keys[3].pubkey;
    const { value } = await accountsAt(
      [r.mint, curve.toBase58(), curveToken.toBase58()],
      record.slot,
    );
    const initialInventory = await verifyPumpCreate(
      intent.input,
      tx,
      account(value[0]),
      account(value[1]),
      account(value[2]),
    );
    assertCredit(
      tokenDelta(
        record,
        tx,
        curveToken.toBase58(),
        curve.toBase58(),
        r.mint,
        6,
        pumpTokenProgramId.toBase58(),
        true,
      ) === BigInt(initialInventory),
    );
  } else if (intent.kind === 'memo') {
    const ix = memo(key(r.owner, true), key(r.mint), intent.input.commitment);
    const { instructions } = actions(tx);
    assertCredit(
      instructions.length === 1 &&
        instructions[0].programId.equals(MEMO) &&
        instructions[0].data.equals(ix.data) &&
        r.mint === intent.input.mint,
    );
  } else {
    await verifyFinalStream(r, record, tx);
  }
}
async function verifyFinalStream(r: Receipt, record: Ledger, tx: Transaction) {
  if (!r.stream) throw Error('Missing stream ID.');
  const l = await loadStream(r.stream, record.slot);
  const program = l.program.toBase58(),
    sender = l.owner.toBase58(),
    recipient = l.recipient.toBase58();
  const escrow = l.escrow.toBase58(),
    treasury = l.instruction.keys[6].pubkey.toBase58();
  assertCredit(l.mint.toBase58() === r.mint);
  const changes = (address: PublicKey, owner: string, created = false, closed = false) =>
    tokenDelta(record, tx, address.toBase58(), owner, r.mint, l.decimals, program, created, closed);
  const checkIx = (ix: TransactionInstruction) => {
    const expected = new Transaction({ feePayer: key(r.owner, true), recentBlockhash: r.blockhash }).add(ix);
    assertCredit(expected.serializeMessage().equals(actions(tx).serializeMessage()));
  };
  if (r.intent.kind === 'vesting') {
    const v = r.intent.input;
    const approved = streamV2(
      key(r.owner, true),
      key(v.recipient, true),
      key(v.mint),
      l.program,
      schedule(v),
      r.intent.nonce,
    );
    checkIx(approved.instruction);
    const debit = l.terms.raw + l.fee;
    assertCredit(
      sender === r.owner &&
        v.mint === r.mint &&
        v.decimals === l.decimals &&
        approved.stream.equals(l.stream) &&
        l.recipient.equals(approved.recipient) &&
        l.instruction.data.equals(approved.instruction.data) &&
        changes(l.ata, sender) === -debit &&
        changes(l.escrow, escrow, true) === debit &&
        display(debit, l.decimals) === r.tokenDebit,
    );
  } else if (r.intent.kind === 'claim') {
    const intent = r.intent,
      raw = units(intent.input.amount, l.decimals);
    const fee = -changes(l.escrow, escrow, false, true) - raw;
    // Fee accrual is time dependent. Derive the exact prepaid balance from
    // the transaction's own pre-state and verify the approved maximum.
    const idx = tx.compileMessage().accountKeys.findIndex((x) => x.equals(l.escrow));
    const before = record.meta.preTokenBalances.find((x) => x.accountIndex === idx);
    if (!before) throw Error('Missing pre-claim escrow.');
    const unpaid = BigInt(before.uiTokenAmount.amount) - (l.terms.raw - BigInt(intent.previous));
    assertCredit(
      fee >= 0n &&
        fee <= unpaid &&
        unpaid.toString() === intent.fee &&
        unpaid <= l.fee &&
        l.feeWithdrawn >= fee,
    );
    checkIx(withdrawV2(l, l.recipient, raw));
    assertCredit(
      recipient === r.owner &&
        intent.input.stream === r.stream &&
        l.withdrawn >= BigInt(intent.previous) + raw &&
        changes(l.recipientAta, recipient) === raw &&
        changes(l.escrow, escrow, false, true) === -raw - fee &&
        (l.fee === 0n ? fee === 0n : changes(l.treasuryAta, treasury) === fee),
    );
  } else throw Error('Unknown stream action.');
}

function result(r: Receipt, status: Outcome, detail: string, slot?: number): Receipt {
  return { ...r, status, detail, slot };
}
async function reconcile(r: Receipt): Promise<Receipt> {
  try {
    await assertDevnet();
    const status = await history(r.signature);
    if (!status) {
      const height = natural(await rpc<number>('getBlockHeight', [finalized]));
      if (height <= r.lastValidBlockHeight)
        return result(r, 'pending', 'Waiting for a devnet signature status.');
      // A missing recent status is insufficient. Only classify an expired create
      // after checking history, finalized blockhash validity and the intended account.
      const address =
        r.intent.kind === 'launch' || r.intent.kind === 'pump'
          ? r.mint
          : r.intent.kind === 'vesting' ? r.stream : undefined;
      if (address) {
        const check = await rpc<Value<boolean> & { context: { slot: number } }>('isBlockhashValid', [
          r.blockhash,
          finalized,
        ]);
        if (
          check.value === false &&
          natural(check.context.slot) > 0 &&
          (await accountsAt([address], check.context.slot)).value[0] === null &&
          (await ledger(r.signature)) === null &&
          (await history(r.signature)) === null
        )
          return result(r, 'expired', 'Blockhash expired. No finalized transaction or new account found.');
      }
      return result(r, 'unresolved', 'Past expiry. Check the explorer before taking any action.');
    }
    const slot = natural(status.slot);
    if (status.confirmationStatus !== 'finalized') {
      if (status.err !== null) return result(r, 'pending', 'Possible rejection. Waiting for finality.', slot);
      return status.confirmationStatus === 'confirmed'
        ? result(r, 'confirmed', 'Confirmed. Waiting for finality.', slot)
        : result(r, 'pending', 'Submitted. Waiting for confirmation.', slot);
    }
    const record = await ledger(r.signature);
    if (!record || record.slot !== slot) throw Error('Waiting for finalized transaction history.');
    if (status.err != null && record.meta?.err != null) {
      const tx = signedRecord(r.signature, record, status.err);
      if ((await hashMessage(tx.serializeMessage())) === r.messageHash)
        return result(r, 'failed', 'Finalized with an error. A network fee may have been charged.', slot);
    }
    if (status.err !== null) throw Error('Conflicting finalized status.');
    await verifyFinal(r, record);
    return result(r, 'finalized', 'Finalized transaction and expected effects verified.', slot);
  } catch (e) {
    return result(
      r,
      'unresolved',
      (e instanceof Error ? e.message.slice(0, 180) : 'Unable to verify submission.') + ' Do not resubmit.',
    );
  }
}
export async function refreshReceipt(signature: string): Promise<Receipt> {
  const load = () => {
    const x = listReceipts().find((v) => v.signature === signatureText(signature));
    if (!x) throw Error('No saved receipt for this signature.');
    return x;
  };
  return exclusive(load().owner, async () => saveReceipt(await reconcile(load())));
}

/** A signature alone can prove chain status, never the original off-chain intent. */
export async function lookupSignature(signature: string) {
  signatureText(signature);
  await assertDevnet();
  const status = await history(signature);
  if (!status) return { status: 'unresolved', detail: 'No history found. This does not prove failure.' };
  if (status.confirmationStatus !== 'finalized')
    return {
      status: status.confirmationStatus === 'confirmed' ? 'confirmed' : 'pending',
      detail: 'Wait for finality.',
    };
  const record = await ledger(signature);
  if (!record || record.slot !== status.slot) throw Error('Finalized transaction details unavailable.');
  if (status.err != null && record.meta?.err != null) {
    signedRecord(signature, record, status.err);
    return { status: 'failed', detail: 'Finalized with an error.' };
  }
  if (status.err !== null) throw Error('Conflicting finalized status.');
  const tx = signedRecord(signature, record);
  return {
    status: 'finalized',
    detail:
      'Signature verified at slot ' +
      record.slot +
      '. Signer ' +
      tx.feePayer!.toBase58() +
      '. No saved approval. Check the transaction details in the explorer.',
  };
}
// Exclude generated IDs, draft timestamps and public notes from economic identity.
// A later same-size withdrawal is distinct once the on-chain withdrawn total advances.
function actionKey(intent: Intent) {
  const x = intent.input;
  switch (intent.kind) {
    case 'launch': {
      const a = intent.input;
      return JSON.stringify([
        intent.kind,
        x.owner,
        a.classic === true,
        a.name,
        a.symbol,
        a.decimals,
        String(units(a.supply, a.decimals)),
        a.uri ?? '',
      ]);
    }
    case 'pump':
      return JSON.stringify([
        intent.kind,
        intent.input.owner,
        intent.input.name,
        intent.input.symbol,
        intent.input.uri,
      ]);
    case 'vesting': {
      const a = intent.input,
        s = schedule(a);
      return JSON.stringify([
        intent.kind,
        x.owner,
        a.mint,
        a.recipient,
        a.decimals,
        String(s.raw),
        s.start,
        s.cliff,
        s.end,
      ]);
    }
    case 'claim':
      return JSON.stringify([intent.kind, x.owner, intent.input.stream, intent.previous]);
    case 'memo':
      return JSON.stringify([intent.kind, x.owner, intent.input.mint, intent.input.commitment]);
  }
}

async function preventDuplicates(owner: string, digest: string, intent: Intent) {
  for (const r of listReceipts().filter((x) => x.owner === owner)) {
    const same =
      (r.digest === digest && r.intent.kind === intent.kind) || actionKey(r.intent) === actionKey(intent);
    if (!same && r.status === 'finalized') continue;
    // A local status alone is never proof of failure or permission to replace.
    const state = saveReceipt(await reconcile(r));
    if (state.status === 'failed' || state.status === 'expired') continue;
    if (state.status !== 'finalized') throw Error('Resolve the previous devnet receipt before signing again.');
    if (
      same &&
      (intent.kind !== 'claim' || (r.intent.kind === 'claim' && r.intent.previous === intent.previous))
    )
      throw Error('This exact action already finalized. Review its receipt.');
  }
}
export async function submitDevnet(q: Preview, approval: Approval): Promise<Receipt> {
  const state = previews.get(q);
  if (!state) throw Error('This preview is missing or already used. Build a fresh preview.');
  const provider = wallet();
  previews.delete(q);
  const sameWallet = () => {
    if (
      provider !== (window as Window & { phantom?: { solana?: Phantom } }).phantom?.solana ||
      provider.publicKey?.toBase58() !== q.owner ||
      !approval.current()
    )
      throw Error('Connected wallet or details changed. Review a new preview.');
  };
  if (!/^[a-f0-9]{64}$/.test(approval.digest)) throw Error('Invalid approval record.');
  return exclusive(q.owner, async () => {
    sameWallet();
    await preventDuplicates(q.owner, approval.digest, state.intent);
    await freshness(q, state.lock);
    const check = await simulate(key(q.owner, true), q.base64, state, q.feeLamports);
    if (check.estimatedDebitLamports !== q.estimatedDebitLamports || check.tokenDebit !== q.tokenDebit)
      throw Error('The simulated cost changed. Review a fresh preview.');
    await approval.guard();
    sameWallet();
    const unsigned = Transaction.from(Buffer.from(q.base64, 'base64'));
    const expected = unsigned.serializeMessage();
    if (state.pump) unsigned.partialSign(state.pump.mintSigner);
    const signed = Transaction.from(
      Buffer.from((await provider.signTransaction(unsigned)).serialize({
        requireAllSignatures: false,
        verifySignatures: false,
      })),
    );
    if (!expected.equals(signed.serializeMessage()))
      throw Error('Wallet changed the transaction details. No transaction was submitted.');
    if (!signed.signature || signed.signatures.some(({ signature }) => !signature))
      throw Error('Wallet returned a transaction missing a signature. No transaction was submitted.');
    if (!signed.verifySignatures())
      throw Error('Wallet returned an invalid transaction signature. No transaction was submitted.');
    await freshness(q, state.lock);
    const signature = bs58.encode(signed.signature);
    const messageHash = await hashMessage(expected);
    await approval.guard();
    sameWallet();
    // No await between the durable write and handing these exact signed bytes to the RPC.
    const pending = saveReceipt({
      version: 1,
      network: 'devnet',
      signature,
      owner: q.owner,
      mint: q.mint,
      stream: q.stream,
      intent: state.intent,
      digest: approval.digest,
      messageHash,
      blockhash: signed.recentBlockhash!,
      lastValidBlockHeight: q.lastValidBlockHeight,
      feeLamports: q.feeLamports,
      debitLamports: q.estimatedDebitLamports,
      tokenDebit: q.tokenDebit,
      submittedAt: Date.now(),
      status: 'pending',
      detail: 'Submission pending. Check this receipt before retrying.',
    });
    try {
      const returned = await rpc<string>('sendTransaction', [
        signed.serialize().toString('base64'),
        {
          ...encoding,
          skipPreflight: false,
          preflightCommitment: 'confirmed',
          maxRetries: 1,
        },
      ]);
      if (returned !== signature) throw Error('Unexpected signature.');
    } catch {
      return saveReceipt(
        result(
          pending,
          'unresolved',
          'Submission uncertain. Recheck the saved signature. Do not submit again.',
        ),
      );
    }
    return saveReceipt(await reconcile(pending));
  });
}
