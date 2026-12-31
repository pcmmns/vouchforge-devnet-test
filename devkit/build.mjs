import { build } from 'esbuild';
import { copyFileSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
await build({
  entryPoints: ['pump.ts'], outfile: 'types/pump.mjs', bundle: true, packages: 'external',
  format: 'esm', platform: 'node', target: 'es2022',
});
const {metafile} = await build({
  metafile: true,
  entryPoints: ['devnet.ts'], outfile: 'devnet.mjs', bundle: true,
  format: 'esm', platform: 'browser', target: 'es2022', minify: true,
  inject: ['./shim.ts'], define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'eof',
});
copyFileSync('types/devnet.d.ts', 'devnet.d.mts');
copyFileSync('types/schedule.d.ts', 'schedule.d.ts');
const byLicense = new Map();
const included = Object.entries(metafile.outputs['devnet.mjs'].inputs).filter(([,v])=>v.bytesInOutput > 0);
// SPL imports this package under its old module name. Check the actual
// contributor to the bundle as well as its identity in the npm lock.
const converters = included.filter(([file]) => file.includes('/bigint-buffer/'));
if (converters.length !== 1 || !converters[0][0].endsWith('/bigint-buffer/index.mjs'))
  throw Error('Expected exactly one pure-JS integer converter in the wallet bundle.');
const converter = JSON.parse(readFileSync(converters[0][0].replace(/index\.mjs$/, 'package.json'), 'utf8'));
if (converter.name !== '@layerzerolabs/bigint-buffer-shim' || converter.version !== '4.0.28')
  throw Error('Unexpected integer converter. Review the package and its token amount tests.');
const dirs = new Set(included.map(([file]) => file.match(/^((?:node_modules\/)+(?:.*\/node_modules\/)?(?:@[^/]+\/)?[^/]+)/)?.[1]).filter(Boolean));
for (const dir of [...dirs].sort()) {
  const {name,version,license} = JSON.parse(readFileSync(dir + '/package.json','utf8'));
  const file = readdirSync(dir).find(s => /^licen[cs]e(\.|$)/i.test(s));
  const fallback = {
    borsh: 'node_modules/@solana/spl-token/LICENSE',
    bs58: 'node_modules/bs58/LICENSE',
    '@coral-xyz/anchor': 'licenses/anchor-apache-2.0.txt',
    '@coral-xyz/borsh': 'licenses/anchor-apache-2.0.txt',
    '@pump-fun/agent-payments-sdk': 'licenses/pump-agent-payments-isc.txt',
    '@pump-fun/pump-sdk': 'licenses/pump-sdk-mit.txt',
  }[name];
  if (!file && !fallback) throw Error('Missing notice for ' + name + ' (' + license + ')');
  const text = readFileSync(file ? dir + '/' + file : fallback, 'utf8').trim();
  if (!byLicense.has(text)) byLicense.set(text, []);
  byLicense.get(text).push(name + ' ' + version);
}
const notices = Array.from(byLicense, ([text,names]) => [...new Set(names)].join(', ') + '\n\n' + text);
writeFileSync('THIRD_PARTY_NOTICES.txt', notices.join('\n\n' + '-'.repeat(72) + '\n\n') + '\n');
