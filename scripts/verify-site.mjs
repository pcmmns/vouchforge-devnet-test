// Seal the built entry once, then verify the entire Pages artifact without rewriting it.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const seal = process.argv[2] === '--seal'
const sumFile = 'SHA256SUMS'
const policyFile = 'signing-policy.txt'
const policySlots = Array.from({ length: 16 }, (_, i) => `policy/${i}/${policyFile}`)
const mode = process.env.PACT_DEVNET_SIGNING ?? 'enabled'
assert(['enabled', 'paused'].includes(mode), 'PACT_DEVNET_SIGNING must be enabled or paused')

const files = readdirSync(dist, { recursive: true, withFileTypes: true }).flatMap((entry) => {
  assert(entry.isDirectory() || entry.isFile(), 'Only regular files and directories are allowed')
  return entry.isFile() ? [join(entry.parentPath, entry.name).slice(dist.length).replaceAll('\\', '/')] : []
})
const fixed = [
  'index.html',
  'THIRD_PARTY_NOTICES.txt',
  'favicon.svg',
  'vouchforge.svg',
  'test-token.json',
  'type/OFL.txt',
  'type/head/OFL.txt',
  'type/mono/OFL.txt',
  'type/Inter_400Regular.ttf',
  'type/Inter_700Bold.ttf',
  'type/head/Manrope_700Bold.ttf',
  'type/mono/DMMono_400Regular.ttf',
]
if (!seal) fixed.push(sumFile, policyFile, ...policySlots)
for (const file of fixed) assert(files.includes(file), 'Missing ' + file)
for (const file of files) {
  assert(
    fixed.includes(file) || /^assets\/index-[a-zA-Z0-9_-]+\.(js|css)$/.test(file),
    'Unrecognized public asset ' + file,
  )
  assert(lstatSync(join(dist, file)).size > 0, 'Empty ' + file)
}
const read = (path) => readFileSync(join(dist, path), 'utf8')
const digest = (path, algorithm, encoding) =>
  createHash(algorithm)
    .update(readFileSync(join(dist, path)))
    .digest(encoding)
const sri = (path) => 'sha384-' + digest(path, 'sha384', 'base64')
const one = (suffix) => {
  const found = files.filter((path) => path.endsWith(suffix))
  assert.equal(found.length, 1, 'Expected one bundled ' + suffix + ' asset')
  return found[0]
}
const script = one('.js'),
  css = one('.css')
const { uploadOrigin } = await import('../lib/uploads.mjs')
assert(/^(|https:\/\/[a-z0-9.-]+)$/.test(uploadOrigin), 'Picture service must be a plain HTTPS origin')
const uploads = uploadOrigin && ' ' + uploadOrigin
const scriptHash = sri(script),
  cssHash = sri(css)
assert(read(script).includes('https://api.devnet.solana.com'), 'Devnet module missing from entry')
assert(!read(script).includes('./devnet.mjs'), 'Mutable wallet import in entry')
assert(read(script).includes(policyFile), 'Signing policy missing from entry')
const policy = 'VouchForge devnet ' + mode + ' ' + scriptHash + '\n'
const csp = [
  "default-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "script-src '" + scriptHash + "'",
  "script-src-attr 'none'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data:" + uploads,
  "connect-src 'self' https://api.devnet.solana.com https://api.mainnet.solana.com " +
    'https://solana-rpc.publicnode.com https://solana.api.onfinality.io https://api.jup.ag ' +
    'https://api.dexscreener.com https://api.rugcheck.xyz https://api.geckoterminal.com' +
    uploads,
].join('; ')
const meta = '<meta http-equiv="Content-Security-Policy" content="' + csp + '" />'
const moduleTag = '<script type="module" crossorigin src="./' + script + '"'
const stylesTag = '<link rel="stylesheet" crossorigin href="./' + css + '"'
const signedModule = moduleTag + ' integrity="' + scriptHash + '"></script>'
const signedStyles = stylesTag + ' integrity="' + cssHash + '">'
let html = read('index.html')
if (seal) {
  html = html
    .replace('<meta charset="utf-8" />', '<meta charset="utf-8" />\n    ' + meta)
    .replace(moduleTag + '></script>', signedModule)
    .replace(stylesTag + '>', signedStyles)
  writeFileSync(join(dist, 'index.html'), html)
  writeFileSync(join(dist, policyFile), policy, { flag: 'wx' })
  files.push(policyFile)
  for (const file of policySlots) {
    mkdirSync(dirname(join(dist, file)), { recursive: true })
    writeFileSync(join(dist, file), policy, { flag: 'wx' })
    files.push(file)
  }
}
assert.equal(read(policyFile), policy, 'Unexpected signing mode or entry digest')
for (const file of policySlots)
  assert.equal(read(file), policy, 'Unexpected signing mode or entry digest in ' + file)
assert.match(html, /<html[^>]*\bdata-portable="true"/)
assert(
  html.includes(meta) && html.indexOf(meta) < html.search(/<(?:link|script)\b/i),
  'CSP must precede public assets',
)
assert.equal(html.match(/<script\b/gi)?.length, 1, 'Unexpected scripts')
assert(html.includes(signedModule) && html.includes(signedStyles), 'Entry integrity mismatch')
assert(!/<(?:base|iframe|object|embed|style)\b|\son\w+\s*=/i.test(html), 'Unexpected active HTML')
function localReference(path, ref) {
  if (ref.startsWith('#') || ref.startsWith('data:image/')) return
  assert(!/^(?:\/|[a-z]+:)/i.test(ref), 'Expected local relative URL in ' + path + ': ' + ref)
  const resolved = posix.normalize(posix.join(dirname(path), ref.split(/[?#]/)[0]))
  assert(files.includes(resolved), 'Missing local asset ' + resolved)
}
for (const [, ref] of html.matchAll(/(?:src|href)="([^"]+)"/g)) localReference('index.html', ref)
for (const [, ref] of read(css).matchAll(/url\(\s*["']?([^"')\s]+)["']?\s*\)/g)) localReference(css, ref)
const sums = files
  .filter((path) => path !== sumFile)
  .sort()
  .map((path) => digest(path, 'sha256', 'hex') + '  ' + path + '\n')
  .join('')
if (seal) writeFileSync(join(dist, sumFile), sums, { flag: 'wx' })
assert.equal(read(sumFile), sums, 'Release checksum mismatch')
console.log(
  (seal ? 'Sealed ' : 'Verified ') +
    (files.length + Number(seal)) +
    ' public files, relative paths, CSP, integrity and devnet signing policy (' +
    mode +
    ')',
)
