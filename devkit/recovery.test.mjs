import test from 'node:test';
import assert from 'node:assert/strict';
import { ComputeBudgetProgram, Keypair, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { getAssociatedTokenAddressSync, unpackAccount, unpackMint } from '@solana/spl-token';
import { FailedTransactionMetadata, LiteSVM } from 'litesvm';
import bs58 from 'bs58';
import * as app from './devnet.mjs';

// The keys, signed transactions and ledger exist only in this process.
// Every fetch is replaced, including requests that simulate a transport failure.
function fixture(t) {
  const vm = new LiteSVM().withSigverify(false);
  const signer = Keypair.generate(),
    owner = signer.publicKey.toBase58();
  vm.setAccount(signer.publicKey, {
    owner: SystemProgram.programId,
    data: Buffer.alloc(0),
    lamports: 1e10,
    executable: false,
  });
  const saved = new Map();
  const opts = {
    sends: 0,
    signs: 0,
    guards: 0,
    height: 50,
    slot: 100,
    status: 'finalized',
    ledger: null,
    error: null,
    atSend: null,
    valid: false,
    busy: false,
    disconnected: false,
    drop: false,
    timeout: false,
    corrupt: false,
    missingSignature: false,
    invalidSignature: false,
    paused: 0,
    switched: false,
    replaced: false,
    stale: false,
    denyWrite: false,
    feeDelta: 0,
  };
  const storage = {
    get length() {
      return saved.size;
    },
    key: (index) => [...saved.keys()][index] ?? null,
    getItem: (k) => saved.get(k) ?? null,
    setItem(k, value) {
      if (opts.denyWrite) throw Error('Storage denied');
      saved.set(k, value);
    },
  };
  const wallet = {
    isPhantom: true,
    publicKey: signer.publicKey,
    async signTransaction(unsigned) {
      opts.signs++;
      const tx = Transaction.from(unsigned.serialize({ requireAllSignatures: false, verifySignatures: false }));
      // Like Phantom: add a priority fee when nothing is signed yet and none is set.
      if (
        tx.signatures.every((s) => !s.signature) &&
        !tx.instructions.some((ix) => ix.programId.equals(ComputeBudgetProgram.programId))
      )
        tx.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1000 }));
      if (opts.corrupt) tx.instructions[0].data[4] ^= 1;
      if (opts.replaced) window.phantom.solana = { ...wallet };
      if (opts.switched) wallet.publicKey = Keypair.generate().publicKey;
      tx.sign(signer);
      if (opts.missingSignature) tx.signatures[0].signature = null;
      if (opts.invalidSignature) tx.signatures[0].signature[0] ^= 1;
      return tx;
    },
  };
  const locks = {
    async request(name, options, work) {
      assert.ok(name.endsWith(owner));
      assert.equal(options.ifAvailable, true);
      if (opts.busy) return work(null);
      opts.busy = true;
      try {
        return await work({ name });
      } finally {
        opts.busy = false;
      }
    },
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

  function account(a) {
    return (
      a && {
        owner: a.owner.toBase58(),
        executable: a.executable,
        lamports: Number(a.lamports),
        data: [Buffer.from(a.data).toString('base64'), 'base64'],
      }
    );
  }
  function execute(base64) {
    const tx = Transaction.from(Buffer.from(base64, 'base64'));
    const signature = bs58.encode(tx.signature);
    opts.atSend = { receipt: app.receipts()[0], signature, base64 };
    if (opts.drop) return signature;
    const keys = tx.compileMessage().accountKeys;
    const balances = () => keys.map((k) => Number(vm.getAccount(k)?.lamports ?? 0));
    const preBalances = balances();
    const result = vm.withSigverify(true).sendTransaction(tx);
    vm.withSigverify(false);
    if (result instanceof FailedTransactionMetadata) throw Error(result.toString());
    const mintKey = tx.instructions[0].keys[1].pubkey;
    const mintInfo = vm.getAccount(mintKey),
      program = mintInfo.owner;
    const mint = unpackMint(mintKey, { ...mintInfo, data: Buffer.from(mintInfo.data) }, program);
    const ata = getAssociatedTokenAddressSync(mintKey, signer.publicKey, false, program);
    const balance = vm.getAccount(ata);
    const amount = unpackAccount(ata, { ...balance, data: Buffer.from(balance.data) }, program).amount;
    opts.ledger = {
      slot: 100,
      transaction: [base64, 'base64'],
      meta: {
        err: null,
        fee: 5000,
        preBalances,
        postBalances: balances(),
        preTokenBalances: [],
        postTokenBalances: [
          {
            accountIndex: keys.findIndex((k) => k.equals(ata)),
            mint: mintKey.toBase58(),
            owner,
            programId: program.toBase58(),
            uiTokenAmount: { amount: String(amount), decimals: mint.decimals },
          },
        ],
      },
    };
    return signature;
  }
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://api.devnet.solana.com');
    const { method, params, id } = JSON.parse(init.body);
    const ok = (result) => Response.json({ jsonrpc: '2.0', id, result });
    const context = { slot: opts.slot };
    switch (method) {
      case 'getGenesisHash':
        return ok('EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG');
      case 'getBlockHeight':
        return ok(opts.height);
      case 'getLatestBlockhash':
        return ok({ value: { blockhash: vm.latestBlockhash(), lastValidBlockHeight: 100 } });
      case 'getMinimumBalanceForRentExemption':
        return ok(Number(vm.minimumBalanceForRentExemption(BigInt(params[0]))));
      case 'getFeeForMessage':
        return ok({ value: 5000 });
      case 'getMultipleAccounts': {
        const [addresses, config] = params;
        if (config.commitment === 'finalized' && opts.stale) context.slot = 99;
        return ok({ context, value: addresses.map((key) => account(vm.getAccount(new PublicKey(key)))) });
      }
      case 'simulateTransaction': {
        const tx = Transaction.from(Buffer.from(params[0], 'base64'));
        const result = vm.simulateTransaction(tx);
        if (result instanceof FailedTransactionMetadata) throw Error(result.toString());
        const post = new Map(
          result.postAccounts().map(([k, a]) => [
            k.toBase58(),
            {
              owner: new PublicKey(a.owner()),
              executable: a.executable(),
              lamports: a.lamports(),
              data: a.data(),
            },
          ]),
        );
        const accounts = params[1].accounts.addresses.map((k) => account(post.get(k)));
        accounts[0].lamports -= opts.feeDelta;
        return ok({ context, value: { err: null, accounts } });
      }
      case 'sendTransaction': {
        opts.sends++;
        const signature = execute(params[0]);
        if (opts.timeout) throw Error('Response interrupted');
        return ok(signature);
      }
      case 'getSignatureStatuses':
        assert.equal(params[1]?.searchTransactionHistory, true);
        if (opts.disconnected) throw Error('RPC offline');
        return ok({
          context,
          value: [opts.status ? { confirmationStatus: opts.status, err: opts.error, slot: 100 } : null],
        });
      case 'getTransaction':
        assert.equal(params[1].commitment, 'finalized');
        return ok(opts.ledger);
      case 'isBlockhashValid':
        return ok({ context, value: opts.valid });
      default:
        throw Error('Unexpected mock method ' + method);
    }
  });
  const approval = {
    digest: 'f'.repeat(64),
    current: () => true,
    async guard() {
      opts.guards++;
      if (opts.paused === opts.guards) throw Error('Signing paused');
    },
  };
  const preview = () =>
    app.buildLaunch({
      owner,
      name: 'Pact demo',
      symbol: 'DEMO',
      decimals: 6,
      supply: '100.000001',
      commitment: 'VouchForge v1 ' + approval.digest,
    });
  return { opts, saved, approval, preview, submit: async () => app.submitDevnet(await preview(), approval) };
}

test('signed launch is durably journaled before send and recovered from a lost reply after reload', async (t) => {
  const { opts, saved, submit, approval } = fixture(t);
  opts.timeout = true;
  const receipt = await submit();
  assert.equal(receipt.status, 'unresolved');
  assert.equal(opts.atSend.receipt.status, 'pending');
  assert.equal(opts.atSend.receipt.signature, opts.atSend.signature);
  assert.equal(opts.atSend.receipt.mint, receipt.mint);
  assert.equal(opts.guards, 2);
  assert.ok(opts.ledger);
  assert.equal(saved.size, 1);
  assert.ok(![...saved.values()][0].includes(opts.atSend.base64));
  const reloaded = await import('./devnet.mjs?reloaded');
  assert.equal(reloaded.receipts()[0].signature, receipt.signature);
  opts.status = 'confirmed';
  assert.equal((await reloaded.refreshReceipt(receipt.signature)).status, 'confirmed');
  opts.status = 'finalized';
  assert.equal((await reloaded.refreshReceipt(receipt.signature)).status, 'finalized');
  assert.equal((await reloaded.lookupSignature(receipt.signature)).status, 'finalized');
  assert.equal(app.receipts()[0].status, 'finalized');
  await assert.rejects(submit(), /already finalized/);
  approval.digest = '7'.repeat(64);
  await assert.rejects(submit(), /already finalized/);
  assert.equal(opts.signs, 1);
  assert.equal(opts.sends, 1);
});

test('legacy receipts remain visible and block duplicate launches', async (t) => {
  const { opts, saved, submit } = fixture(t);
  opts.timeout = true;
  const receipt = await submit();
  const key = 'vouchforge.devnet.v1/' + receipt.signature;
  const oldKey = 'pactlaunch.devnet.v1/' + receipt.signature;
  const value = saved.get(key);
  saved.delete(key);
  saved.set(oldKey, value);
  assert.equal(app.receipts()[0].signature, receipt.signature);
  opts.disconnected = true;
  await assert.rejects(submit(), /Resolve the previous/);
  opts.disconnected = false;
  opts.status = 'finalized';
  assert.equal((await app.refreshReceipt(receipt.signature)).status, 'finalized');
  assert.ok(saved.has(oldKey));
  assert.ok(!saved.has(key));
  saved.set(key, value);
  assert.throws(() => app.receipts(), /Duplicate local receipts/);
});

test('stale state, inconsistent credit and a missing history leave a signed launch unresolved', async (t) => {
  const { opts, submit } = fixture(t);
  opts.stale = true;
  const receipt = await submit();
  assert.equal(receipt.status, 'unresolved');
  assert.match(receipt.detail, /Stale/);
  opts.stale = false;
  const entry = opts.ledger.meta.postTokenBalances[0].uiTokenAmount;
  entry.amount = '100000000';
  assert.equal((await app.refreshReceipt(receipt.signature)).status, 'unresolved');
  entry.amount = '100000001';
  opts.disconnected = true;
  await assert.rejects(submit(), /Resolve the previous/);
  opts.disconnected = false;
  opts.status = null;
  opts.height = 101;
  assert.equal((await app.refreshReceipt(receipt.signature)).status, 'unresolved');
  opts.status = 'finalized';
  assert.equal((await app.refreshReceipt(receipt.signature)).status, 'finalized');
  assert.equal(opts.sends, 1);
});

test('pending signature blocks replacement through expiry until finalized absence is corroborated', async (t) => {
  const { opts, submit } = fixture(t);
  opts.drop = true;
  opts.status = null;
  const receipt = await submit();
  assert.equal(receipt.status, 'pending');
  await assert.rejects(submit(), /Resolve the previous/);
  opts.height = 101;
  opts.valid = true;
  assert.equal((await app.refreshReceipt(receipt.signature)).status, 'unresolved');
  opts.valid = false;
  assert.equal((await app.refreshReceipt(receipt.signature)).status, 'expired');
  assert.equal(opts.sends, 1);
});

test('a transaction error requires matching finalized history and signature', async (t) => {
  const { opts, submit } = fixture(t);
  opts.status = 'confirmed';
  opts.error = { InstructionError: [0, 'InvalidArgument'] };
  const receipt = await submit();
  assert.equal(receipt.status, 'pending');
  opts.status = 'finalized';
  assert.equal((await app.refreshReceipt(receipt.signature)).status, 'unresolved');
  opts.ledger.meta.err = opts.error;
  assert.equal((await app.refreshReceipt(receipt.signature)).status, 'failed');
  const wrong = Buffer.from(opts.ledger.transaction[0], 'base64');
  wrong[1] ^= 1;
  opts.ledger.transaction[0] = wrong.toString('base64');
  await assert.rejects(app.lookupSignature(receipt.signature), /signature mismatch/);
  assert.equal((await app.refreshReceipt(receipt.signature)).status, 'unresolved');
});

test('cross-tab lock, stale quote, changed costs and disabled release stop before approval', async (t) => {
  const { opts, preview, approval } = fixture(t);
  for (const [flag, value, error] of [
    ['busy', true, /another tab/],
    ['height', 101, /expired/],
    ['feeDelta', 1, /cost changed/],
    ['paused', 1, /Signing paused/],
  ]) {
    const quote = await preview();
    const previous = opts[flag];
    opts[flag] = value;
    await assert.rejects(app.submitDevnet(quote, approval), error);
    opts[flag] = previous;
    await assert.rejects(app.submitDevnet(quote, approval), /already used/);
  }
  assert.equal(opts.sends, 0);
  assert.equal(opts.signs, 0);
});

for (const [name, flag, value, error] of [
  ['receipt storage is blocked', 'denyWrite', true, /Storage denied/],
  ['the release is paused during approval', 'paused', 2, /Signing paused/],
  ['the active provider is replaced with the same account', 'replaced', true, /changed/],
  ['the wallet account switches', 'switched', true, /changed/],
  ['the signed transaction has changed', 'corrupt', true, /Wallet changed the transaction details/],
  ['the wallet returns no signature', 'missingSignature', true, /missing a signature/],
  ['the wallet returns an invalid signature', 'invalidSignature', true, /invalid transaction signature/],
]) {
  test('no broadcast after signing when ' + name, async (t) => {
    const { opts, saved, submit } = fixture(t);
    opts[flag] = value;
    await assert.rejects(submit(), error);
    assert.equal(opts.signs, 1);
    assert.equal(opts.sends, 0);
    assert.equal(saved.size, 0);
  });
}
