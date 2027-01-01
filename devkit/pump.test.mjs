import { test } from 'node:test';
import assert from 'node:assert/strict';
import BN from 'bn.js';
import { PUMP_SDK } from '@pump-fun/pump-sdk';
import {
  AccountLayout,
  AccountState,
  AccountType,
  ExtensionType,
  MintLayout,
  TOKEN_2022_PROGRAM_ID,
} from '@solana/spl-token';
import { Keypair, PublicKey, Transaction } from '@solana/web3.js';
import { pack } from '@solana/spl-token-metadata';
import bs58 from 'bs58';
import { buildPumpLaunch, receipts, refreshReceipt, submitDevnet } from './devnet.mjs';
import {
  buildPumpCreateInstruction,
  buildPumpUnsignedTransaction,
  pumpProgramId,
  pumpSupply,
  readPumpFacts,
  simulatePumpDevnet,
  verifyPumpCreate,
} from './types/pump.mjs';

const input = {
  name: 'VouchForge',
  symbol: 'VFORG',
  uri: 'https://example.org/metadata.json',
  mint: 'EzHJResQfyEaVHuCT8fQtRRq1jVK42y1pReJYHpkqfCq',
  owner: '8rftLVFnA1PVc3W7TshZ8RZMnRiWTEDaDCJnEVg1gjAM',
};

async function postLaunchFixture(overrides = {}, launchInput = input) {
  const input = launchInput;
  const mint = new PublicKey(input.mint);
  const owner = new PublicKey(input.owner);
  const instruction = await buildPumpCreateInstruction(input);
  const curveAddress = instruction.keys[2].pubkey;
  const curveTokenAddress = instruction.keys[3].pubkey;
  const realTokenReserves = new BN('793100000000000');
  const zero = new BN(0);
  const curve = {
    virtualTokenReserves: new BN(pumpSupply.toString()),
    virtualQuoteReserves: new BN('30000000000'),
    realTokenReserves,
    realQuoteReserves: zero,
    tokenTotalSupply: new BN(pumpSupply.toString()),
    complete: false,
    creator: owner,
    isMayhemMode: false,
    isCashbackCoin: false,
    quoteMint: PublicKey.default,
    creatorFeeBps: zero,
    canEditCreatorFee: false,
    isHolderReward: false,
    creatorFee: zero,
    protocolFees: zero,
    depth: 0,
    initialVirtualQuoteReserves: zero,
    postCompleteBaseOut: zero,
    postCompleteQuoteIn: zero,
    ...overrides.curve,
  };
  const curveData = await PUMP_SDK.offlinePumpProgram.coder.accounts.encode('bondingCurve', curve);
  const metadata = pack({
    mint,
    updateAuthority: owner,
    name: input.name,
    symbol: input.symbol,
    uri: input.uri,
    additionalMetadata: [],
    ...overrides.metadata,
  });
  const mintLength = 170 + metadata.length;
  const mintData = Buffer.alloc(mintLength);
  MintLayout.encode({
    mintAuthorityOption: 0,
    mintAuthority: PublicKey.default,
    supply: pumpSupply,
    decimals: 6,
    isInitialized: true,
    freezeAuthorityOption: 0,
    freezeAuthority: PublicKey.default,
    ...overrides.mintState,
  }, mintData);
  mintData[165] = AccountType.Mint;
  mintData.writeUInt16LE(ExtensionType.TokenMetadata, 166);
  mintData.writeUInt16LE(metadata.length, 168);
  Buffer.from(metadata).copy(mintData, 170);

  const curveTokenData = Buffer.alloc(AccountLayout.span);
  AccountLayout.encode({
    mint,
    owner: curveAddress,
    amount: overrides.tokenAmount ?? pumpSupply,
    delegateOption: 0,
    delegate: PublicKey.default,
    state: AccountState.Initialized,
    isNativeOption: 0,
    isNative: 0n,
    delegatedAmount: 0n,
    closeAuthorityOption: 0,
    closeAuthority: PublicKey.default,
  }, curveTokenData);

  const accountInfo = (data, accountOwner, changes = {}) => ({
    lamports: 1_000_000,
    data,
    owner: accountOwner,
    executable: false,
    rentEpoch: 0,
    ...changes,
  });
  const tx = new Transaction({ feePayer: owner, recentBlockhash: PublicKey.default.toBase58() });
  tx.add(instruction);
  tx.setSigners(owner, mint);
  return {
    curveAddress,
    curveTokenAddress,
    tx,
    mintInfo: accountInfo(mintData, TOKEN_2022_PROGRAM_ID, overrides.mintInfo),
    curveInfo: accountInfo(curveData, pumpProgramId, overrides.curveInfo),
    curveTokenInfo: accountInfo(curveTokenData, TOKEN_2022_PROGRAM_ID, overrides.curveTokenInfo),
  };
}

test('proof facts come from the chain accounts and reject non-Pump addresses', async () => {
  const mint = new PublicKey(input.mint);
  const { mintInfo, curveInfo } = await postLaunchFixture();
  const held = async (owner) => (owner.toBase58() === input.owner ? pumpSupply / 4n : pumpSupply / 2n);
  const facts = await readPumpFacts(mint, mintInfo, curveInfo, held);
  assert.equal(facts.name, input.name);
  assert.equal(facts.creator, input.owner);
  assert.equal(facts.creatorPercent, 25);
  assert.equal(facts.curvePercent, 50);
  assert.equal(facts.progress, 0);
  const half = await postLaunchFixture({ curve: { realTokenReserves: new BN('396550000000000') } });
  assert.equal((await readPumpFacts(mint, half.mintInfo, half.curveInfo, held)).progress, 50);
  assert.equal(facts.mintAuthority, null);
  assert.equal(facts.supply, (pumpSupply / 1_000_000n).toString());
  await assert.rejects(readPumpFacts(mint, null, curveInfo, held), /No Pump.fun token/);
  await assert.rejects(
    readPumpFacts(mint, mintInfo, { ...curveInfo, owner: PublicKey.default }, held),
    /No Pump.fun token/,
  );
});

test('Pump preview accepts simulated account costs but rejects costs above the cap', async (t) => {
  const owner = input.owner;
  const payer = { owner: PublicKey.default.toBase58(), executable: false, lamports: 100_000_000 };
  let debit = 10_000_000;
  const rpcAccount = (account) => ({
    ...account,
    owner: account.owner.toBase58(),
    data: [account.data.toString('base64'), 'base64'],
  });
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const request = JSON.parse(options.body);
    let result;
    switch (request.method) {
      case 'getGenesisHash':
        result = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
        break;
      case 'getLatestBlockhash':
        result = { value: { blockhash: PublicKey.default.toBase58(), lastValidBlockHeight: 100 } };
        break;
      case 'getFeeForMessage':
        result = { value: 10_000 };
        break;
      case 'getMultipleAccounts':
        result = { context: { slot: 1 }, value: [payer, null, null, null] };
        break;
      case 'simulateTransaction': {
        const addresses = request.params[1].accounts.addresses;
        const fixture = await postLaunchFixture({}, { ...input, owner, mint: addresses[1] });
        result = { value: { err: null, accounts: [
          { ...payer, lamports: payer.lamports - debit },
          rpcAccount(fixture.mintInfo),
          rpcAccount(fixture.curveInfo),
          rpcAccount(fixture.curveTokenInfo),
        ] } };
        break;
      }
      default:
        throw Error('Unexpected RPC call ' + request.method);
    }
    return Response.json({ jsonrpc: '2.0', id: request.id, result });
  });
  const { mint: _mint, ...launch } = input;
  const preview = await buildPumpLaunch(launch);
  assert.equal(preview.kind, 'pump');
  assert.equal(preview.estimatedDebitLamports, debit);
  assert.equal(preview.feeLamports, 10_000);
  debit = 50_000_001;
  await assert.rejects(buildPumpLaunch(launch), /SOL cost outside/);
});

test('Pump launch preserves both signatures and recovers a journaled send after a lost response', async (t) => {
  const signer = Keypair.generate();
  const owner = signer.publicKey.toBase58();
  const { mint: _mint, ...base } = input;
  const launch = { ...base, owner };
  const saved = new Map();
  const storage = {
    get length() { return saved.size; },
    key: (index) => [...saved.keys()][index] ?? null,
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value),
  };
  const wallet = {
    isPhantom: true,
    publicKey: signer.publicKey,
    async signTransaction(tx) {
      assert.equal(tx.signatures.length, 2);
      assert.ok(tx.signatures[1].signature, 'temporary mint signature is present before wallet approval');
      tx.partialSign(signer);
      assert.ok(tx.verifySignatures());
      return tx;
    },
  };
  const locks = {
    async request(_name, _options, work) { return work({}); },
  };
  for (const [name, value] of [
    ['window', Object.assign(new EventTarget(), { localStorage: storage, phantom: { solana: wallet } })],
    ['navigator', { userActivation: { isActive: true }, locks }],
  ]) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
  }
  const payer = { owner: PublicKey.default.toBase58(), executable: false, lamports: 100_000_000 };
  const rpcAccount = (account) => ({
    ...account, owner: account.owner.toBase58(), data: [account.data.toString('base64'), 'base64'],
  });
  let effects;
  let finalEffects;
  let ledger;
  let sends = 0;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const request = JSON.parse(options.body);
    const { method, params, id } = request;
    let result;
    switch (method) {
      case 'getGenesisHash':
        result = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
        break;
      case 'getLatestBlockhash':
        result = { value: { blockhash: PublicKey.default.toBase58(), lastValidBlockHeight: 100 } };
        break;
      case 'getFeeForMessage':
        result = { value: 10_000 };
        break;
      case 'getBlockHeight':
        result = 50;
        break;
      case 'getMultipleAccounts':
        result = { context: { slot: 100 }, value: params[1].commitment === 'finalized'
          ? [rpcAccount(finalEffects.mintInfo), rpcAccount(finalEffects.curveInfo), rpcAccount(finalEffects.curveTokenInfo)]
          : [payer, null, null, null] };
        break;
      case 'simulateTransaction': {
        const addresses = params[1].accounts.addresses;
        effects = await postLaunchFixture({}, { ...launch, mint: addresses[1] });
        result = { context: { slot: 100 }, value: { err: null, accounts: [
          { ...payer, lamports: 90_000_000 },
          rpcAccount(effects.mintInfo), rpcAccount(effects.curveInfo), rpcAccount(effects.curveTokenInfo),
        ] } };
        break;
      }
      case 'sendTransaction': {
        sends++;
        const tx = Transaction.from(Buffer.from(params[0], 'base64'));
        assert.ok(tx.verifySignatures());
        const signature = bs58.encode(tx.signature);
        const pending = receipts()[0];
        assert.equal(pending.signature, signature);
        assert.equal(pending.status, 'pending');
        const keys = tx.compileMessage().accountKeys;
        finalEffects = effects;
        ledger = {
          slot: 100,
          transaction: [params[0], 'base64'],
          meta: {
            err: null,
            fee: 10_000,
            preBalances: [100_000_000],
            postBalances: [90_000_000],
            preTokenBalances: [],
            postTokenBalances: [{
              accountIndex: keys.findIndex((key) => key.equals(effects.curveTokenAddress)),
              mint: pending.mint,
              owner: effects.curveAddress.toBase58(),
              programId: TOKEN_2022_PROGRAM_ID.toBase58(),
              uiTokenAmount: { amount: pumpSupply.toString(), decimals: 6 },
            }],
          },
        };
        throw Error('Response interrupted after submission');
      }
      case 'getSignatureStatuses':
        result = { value: [{ confirmationStatus: 'finalized', err: null, slot: 100 }] };
        break;
      case 'getTransaction':
        result = ledger;
        break;
      default:
        throw Error('Unexpected RPC call ' + method);
    }
    return Response.json({ jsonrpc: '2.0', id, result });
  });
  const approval = { digest: 'f'.repeat(64), guard: async () => {}, current: () => true };
  const preview = await buildPumpLaunch(launch);
  const receipt = await submitDevnet(preview, approval);
  assert.equal(receipt.status, 'unresolved');
  assert.equal(sends, 1);
  assert.ok(![...saved.values()][0].includes(ledger.transaction[0]));
  assert.equal((await refreshReceipt(receipt.signature)).status, 'finalized');
  await assert.rejects(submitDevnet(await buildPumpLaunch(launch), approval), /already finalized/);
  assert.equal(sends, 1);
});

test('Pump post-state verification checks mint, metadata, curve and initial inventory', async () => {
  const fixture = await postLaunchFixture();
  assert.equal(
    await verifyPumpCreate(
      input,
      fixture.tx,
      fixture.mintInfo,
      fixture.curveInfo,
      fixture.curveTokenInfo,
    ),
    pumpSupply.toString(),
  );
});

test('Pump post-state verification rejects changed metadata, authorities, creator and inventory', async () => {
  for (const fixture of [
    await postLaunchFixture({ metadata: { uri: 'https://example.org/changed.json' } }),
    await postLaunchFixture({
      mintState: { mintAuthorityOption: 1, mintAuthority: new PublicKey(input.owner) },
    }),
    await postLaunchFixture({ curve: { creator: new PublicKey(input.mint) } }),
    await postLaunchFixture({ curve: { tokenTotalSupply: new BN(pumpSupply - 1n) } }),
    await postLaunchFixture({ curve: { realQuoteReserves: new BN(1) } }),
    await postLaunchFixture({ curve: { realTokenReserves: new BN(0) } }),
    await postLaunchFixture({ curve: { realTokenReserves: new BN(pumpSupply + 1n) } }),
    await postLaunchFixture({ tokenAmount: pumpSupply - 1n }),
    await postLaunchFixture({ curveTokenInfo: { owner: new PublicKey(input.owner) } }),
  ]) {
    await assert.rejects(
      verifyPumpCreate(input, fixture.tx, fixture.mintInfo, fixture.curveInfo, fixture.curveTokenInfo),
      /differs|expected programs|reviewed launch/,
    );
  }
});

test('Pump post-state verification rejects an unreviewed transaction instruction', async () => {
  const fixture = await postLaunchFixture();
  fixture.tx.add(await buildPumpCreateInstruction(input));
  await assert.rejects(
    verifyPumpCreate(input, fixture.tx, fixture.mintInfo, fixture.curveInfo, fixture.curveTokenInfo),
    /only the reviewed create instruction/,
  );
});

test('Pump create instruction preserves reviewed metadata and requires both signers', async () => {
  const ix = await buildPumpCreateInstruction(input);
  assert.equal(ix.programId.toBase58(), '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P');
  assert.deepEqual(ix.keys.filter((k) => k.isSigner).map((k) => k.pubkey.toBase58()), [input.mint, input.owner]);
  assert.equal(ix.keys[7].pubkey.toBase58(), 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');
  let offset = 8;
  const readString = () => {
    const length = ix.data.readUInt32LE(offset);
    offset += 4;
    const value = ix.data.subarray(offset, offset + length).toString('utf8');
    offset += length;
    return value;
  };
  assert.equal(readString(), input.name);
  assert.equal(readString(), input.symbol);
  assert.equal(readString(), input.uri);
  assert.equal(ix.data.subarray(offset, offset + 32).toString('hex'), ix.keys[5].pubkey.toBuffer().toString('hex'));
  offset += 32;
  assert.deepEqual([...ix.data.subarray(offset)], Array(11).fill(0));
});

test('Pump instruction rejects ambiguous or invalid inputs before construction', async () => {
  for (const change of [
    { name: ' A' },
    { name: 'é'.repeat(17) },
    { symbol: '$VFORG' },
    { uri: 'http://example.org/metadata.json' },
    { uri: 'https://user:password@example.org/metadata.json' },
    { mint: input.owner },
    { owner: 'not-an-address' },
  ]) {
    await assert.rejects(buildPumpCreateInstruction({ ...input, ...change }));
  }
});

test('unsigned Pump transaction binds the wallet, mint, blockhash and single create instruction', async () => {
  const blockhash = new PublicKey(Buffer.alloc(32, 7)).toBase58();
  const encoded = await buildPumpUnsignedTransaction(input, blockhash);
  const tx = Transaction.from(Buffer.from(encoded, 'base64'));
  assert.equal(tx.feePayer.toBase58(), input.owner);
  assert.equal(tx.recentBlockhash, blockhash);
  assert.deepEqual(tx.signatures.map(({ publicKey, signature }) => [publicKey.toBase58(), signature]), [
    [input.owner, null],
    [input.mint, null],
  ]);
  assert.equal(tx.instructions.length, 1);
  const instruction = await buildPumpCreateInstruction(input);
  assert.equal(tx.instructions[0].programId.toBase58(), instruction.programId.toBase58());
  assert.deepEqual(tx.instructions[0].data, instruction.data);
  assert.deepEqual(tx.instructions[0].keys, instruction.keys);
  assert.ok(Buffer.from(encoded, 'base64').length <= 1232);
});

test('unsigned Pump transaction rejects invalid blockhash and invalid launch data', async () => {
  await assert.rejects(buildPumpUnsignedTransaction(input, 'not-a-blockhash'), /blockhash/);
  await assert.rejects(buildPumpUnsignedTransaction({ ...input, mint: input.owner }, PublicKey.default.toBase58()));
});

test('devnet simulation checks network, signs nothing, and reports the simulated payer debit', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  const calls = [];
  const blockhash = new PublicKey(Buffer.alloc(32, 7)).toBase58();
  const payer = { owner: '11111111111111111111111111111111', executable: false, lamports: 100000000 };
  let genesis = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
  let error = null;
  let feeLamports = 10000;
  let payerAfter = 90000000;
  let blockhashSlot = 2;
  let feeSlot = 2;
  let simulationSlot = 2;
  let onGenesis = () => {};
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://api.devnet.solana.com');
    const request = JSON.parse(options.body);
    calls.push(request);
    let result;
    switch (request.method) {
      case 'getGenesisHash': onGenesis(); result = genesis; break;
      case 'getMultipleAccounts':
        result = { context: { slot: 1 }, value: [payer, null, null] }; break;
      case 'getLatestBlockhash':
        result = { context: { slot: blockhashSlot }, value: { blockhash, lastValidBlockHeight: 100 } }; break;
      case 'getFeeForMessage':
        assert.equal(request.params[1].minContextSlot, blockhashSlot);
        result = { context: { slot: feeSlot }, value: feeLamports }; break;
      case 'simulateTransaction': {
        assert.equal(request.params[1].sigVerify, false);
        assert.equal(request.params[1].minContextSlot, blockhashSlot);
        const tx = Transaction.from(Buffer.from(request.params[0], 'base64'));
        assert.ok(tx.signatures.every((s) => s.signature === null));
        result = { context: { slot: simulationSlot }, value: {
          err: error,
          accounts: [
            { ...payer, lamports: payerAfter },
            { owner: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', executable: false, lamports: 1000 },
            { owner: '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P', executable: false, lamports: 1000 },
          ],
        } };
        break;
      }
      default: throw Error('Unexpected RPC call ' + request.method);
    }
    return Response.json({ jsonrpc: '2.0', id: request.id, result });
  };
  const quote = await simulatePumpDevnet(input);
  assert.equal(quote.network, 'devnet');
  assert.equal(quote.feeLamports, 10000);
  assert.equal(quote.estimatedDebitLamports, 10000000);
  assert.equal(quote.limitLamports, 50000000);
  assert.equal(calls.some((call) => call.method === 'sendTransaction'), false);

  error = 'InsufficientFundsForRent';
  await assert.rejects(simulatePumpDevnet(input), /simulation failed/);
  error = null;
  feeLamports = 50001;
  await assert.rejects(simulatePumpDevnet(input), /fee exceeds/);
  feeLamports = 10000;
  payerAfter = 49999999;
  await assert.rejects(simulatePumpDevnet(input), /cost outside/);
  payerAfter = 99995000;
  await assert.rejects(simulatePumpDevnet(input), /cost outside/);
  payerAfter = 90000000;
  feeSlot = 1;
  await assert.rejects(simulatePumpDevnet(input), /stale fee/);
  feeSlot = 2;
  simulationSlot = 1;
  await assert.rejects(simulatePumpDevnet(input), /stale simulation/);
  simulationSlot = 2;
  const mutable = { ...input };
  onGenesis = () => { mutable.name = 'Changed'; mutable.owner = input.mint; };
  const unchanged = await simulatePumpDevnet(mutable);
  const tx = Transaction.from(Buffer.from(unchanged.base64, 'base64'));
  const original = await buildPumpCreateInstruction(input);
  assert.deepEqual(tx.instructions[0].data, original.data);
  assert.equal(unchanged.owner, input.owner);
  onGenesis = () => {};
  genesis = 'wrong-network';
  const count = calls.length;
  await assert.rejects(simulatePumpDevnet(input), /Wrong network/);
  assert.equal(calls.length, count + 1);
});
