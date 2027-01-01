import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { LiteSVM, FailedTransactionMetadata } from 'litesvm';
import { ComputeBudgetProgram, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { AccountLayout, MintLayout, TOKEN_2022_PROGRAM_ID, unpackMint } from '@solana/spl-token';
import { buildLaunch } from './devnet.mjs';

// Test the internal guard without exporting test-only APIs in the wallet module.
// Leave the SPL dependencies external so tests and guard share the same types.
async function loadGuard() {
  const root = fileURLToPath(new URL('.', import.meta.url));
  const dir = await mkdtemp(join(root, 'node_modules', '.mint-test-'));
  try {
    const outfile = join(dir, 'guard.mjs');
    await build({
      absWorkingDir: root,
      entryPoints: ['mint-guard.ts'],
      bundle: true,
      packages: 'external',
      format: 'esm',
      platform: 'node',
      outfile,
    });
    return await import(pathToFileURL(outfile).href);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
const { launchAddresses, verifyLaunch, assertVestingExtensions } = await loadGuard();
const owner = new PublicKey('AN98TMzUAaBZMPfT4cb4B8n4gpD8xpKkRHTERJRS8KPK');
const launch = {
  owner: owner.toBase58(),
  name: 'Pact Test',
  symbol: 'PACT',
  commitment: 'Devnet test disclosure',
  decimals: 6,
  supply: '1000000000.000001',
};

// Exercise the shipped browser module against unsigned, isolated token-program execution.
function simulate(t, alter = () => {}) {
  const vm = new LiteSVM().withSigverify(false);
  const payer = { owner: SystemProgram.programId, lamports: 1e10, data: Buffer.alloc(0), executable: false };
  vm.setAccount(owner, payer);
  const accounts = new Map([[owner.toBase58(), payer]]);
  const rpcAccount = (address) => {
    const a = accounts.get(address);
    return a ? { ...a, owner: a.owner.toBase58(), data: [a.data.toString('base64'), 'base64'] } : null;
  };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://api.devnet.solana.com');
    const { method, params, id } = JSON.parse(init.body);
    const ok = (result) => Response.json({ jsonrpc: '2.0', id, result });
    switch (method) {
      case 'getGenesisHash':
        return ok('EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG');
      case 'getLatestBlockhash':
        return ok({ value: { blockhash: vm.latestBlockhash(), lastValidBlockHeight: 100 } });
      case 'getMinimumBalanceForRentExemption':
        return ok(Number(vm.minimumBalanceForRentExemption(BigInt(params[0]))));
      case 'getFeeForMessage':
        return ok({ value: 5000 });
      case 'getMultipleAccounts':
        return ok({ context: { slot: 42 }, value: params[0].map(rpcAccount) });
      case 'simulateTransaction': {
        const tx = Transaction.from(Buffer.from(params[0], 'base64'));
        assert.equal(tx.signature, null);
        const result = vm.simulateTransaction(tx);
        if (result instanceof FailedTransactionMetadata) throw Error(result.toString());
        for (const [key, a] of result.postAccounts()) {
          accounts.set(key.toBase58(), {
            owner: new PublicKey(a.owner()),
            lamports: Number(a.lamports()),
            data: Buffer.from(a.data()),
            executable: a.executable(),
          });
        }
        const addresses = params[1].accounts.addresses;
        assert.equal(addresses.length, 3);
        alter(accounts.get(addresses[1]), accounts.get(addresses[2]));
        return ok({ context: { slot: 42 }, value: { err: null, accounts: addresses.map(rpcAccount) } });
      }
      default:
        throw Error('Unexpected RPC method ' + method);
    }
  });
  return accounts;
}

const change = (account, offset, value) => {
  const data = Buffer.from(account.data);
  data[offset] = value ?? data[offset] ^ 1;
  return { ...account, data };
};

for (const classic of [true, false]) {
  test(
    (classic ? 'SPL' : 'Token-2022') + ' binds reviewed mint, signer credit, authority changes and memo',
    async (t) => {
      const accounts = simulate(t);
      // Exactly 37 combined UTF-8 bytes trigger the Token-2022 multisig padding rule.
      const input = { ...launch, classic, uri: classic ? '' : 'https://example.org/qxpy' };
      const p = await buildLaunch(input);
      const intent = { ...input, mint: p.mint };
      const [mint, ata] = launchAddresses(intent).map((k) => accounts.get(k));
      const transaction = () => {
        const tx = Transaction.from(Buffer.from(p.base64, 'base64'));
        // Like the app, check the launch without the wallet fee settings.
        tx.instructions = tx.instructions.filter((ix) => !ix.programId.equals(ComputeBudgetProgram.programId));
        return tx;
      };
      const verify = (m = mint, a = ata, stage = 'simulation', tx = transaction()) =>
        verifyLaunch(intent, tx, m, a, stage);

      verify();
      verify(mint, ata, 'finalized');
      for (const field of [
        'mintAuthorityOption',
        'supply',
        'decimals',
        'isInitialized',
        'freezeAuthorityOption',
      ])
        assert.throws(() => verify(change(mint, MintLayout.offsetOf(field))), field);
      for (const field of [
        'mint',
        'owner',
        'amount',
        'delegateOption',
        'state',
        'isNativeOption',
        'delegatedAmount',
        'closeAuthorityOption',
      ])
        assert.throws(() => verify(mint, change(ata, AccountLayout.offsetOf(field))), field);
      assert.throws(() => verify({ ...mint, executable: true }));
      assert.throws(() => verify({ ...mint, owner: SystemProgram.programId }));
      assert.throws(() => verify(change(mint, MintLayout.offsetOf('isInitialized'), 2)));
      assert.throws(() => verify(mint, change(ata, AccountLayout.offsetOf('state'), 2)));
      assert.throws(() => verify({ ...mint, data: Buffer.concat([mint.data, Buffer.alloc(10)]) }));

      const tx = transaction();
      tx.instructions.at(-1).data[0] ^= 1;
      assert.throws(() => verify(mint, ata, 'simulation', tx), /memo/);
      const extra = transaction();
      extra.add(extra.instructions.at(-1));
      assert.throws(() => verify(mint, ata, 'simulation', extra), /instructions/);

      // The original raw amount ends in 01. Simulate a later one-unit transfer and burn.
      const moved = change(ata, AccountLayout.offsetOf('amount'), 0);
      const burned = change(mint, MintLayout.offsetOf('supply'), 0);
      verify(mint, moved, 'finalized');
      verify(burned, moved, 'finalized');
      assert.throws(() => verify(burned, ata, 'finalized'));
      assert.throws(() => verify(change(mint, MintLayout.offsetOf('supply'), 3), ata, 'finalized'));

      if (!classic) {
        assert.equal(mint.data.length, 357);
        const { tlvData } = unpackMint(new PublicKey(p.mint), mint, TOKEN_2022_PROGRAM_ID);
        assertVestingExtensions(tlvData);
        // Pointer authority/destination, update authority, metadata mint/name, URI, padding.
        for (const offset of [170, 202, 238, 270, 306, 342, 356])
          assert.throws(() => verify(change(mint, offset)), /metadata/);
        assert.throws(() => verify(mint, change(ata, 166)), /extensions/);
        assert.throws(() => assertVestingExtensions(tlvData.subarray(0, -1)));
        assert.throws(() => assertVestingExtensions(Buffer.concat([tlvData.subarray(0, 68), tlvData])));
        assert.throws(() => assertVestingExtensions(Buffer.from([12, 0, 0, 0])));
      }
    },
  );
}

test('a simulated credit short by one atomic unit stops the browser preview', async (t) => {
  simulate(t, (_, ata) => {
    ata.data[AccountLayout.offsetOf('amount')] ^= 1;
  });
  await assert.rejects(buildLaunch(launch), /signer credit/);
});
