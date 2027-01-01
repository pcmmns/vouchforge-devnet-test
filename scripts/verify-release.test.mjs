// Exercise a private copy of the actual output, including its generated CSP and integrity attributes.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  copyFileSync,
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('the release verifier rejects drift and unreviewed additions after build', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'vouchforge-verify-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dist = join(root, 'dist')
  cpSync(new URL('../dist/', import.meta.url), dist, { recursive: true })
  const verifier = join(root, 'scripts')
  cpSync(new URL('./verify-site.mjs', import.meta.url), join(verifier, 'verify-site.mjs'))
  cpSync(new URL('../lib/uploads.mjs', import.meta.url), join(root, 'lib', 'uploads.mjs'))
  const check = () => spawnSync(process.execPath, [join(verifier, 'verify-site.mjs')], { encoding: 'utf8' })
  const initial = check()
  assert.equal(initial.status, 0, initial.stderr)
  const js = readdirSync(join(dist, 'assets')).find((name) => name.endsWith('.js'))
  for (const file of [
    'index.html',
    'signing-policy.txt',
    'policy/0/signing-policy.txt',
    'SHA256SUMS',
    'vouchforge.svg',
    join('assets', js),
  ]) {
    const path = join(dist, file)
    const original = readFileSync(path, 'utf8')
    writeFileSync(
      path,
      file === 'index.html'
        ? original.replace('Content-Security-Policy', 'changed-policy')
        : original + ' ',
    )
    const result = check()
    assert.equal(result.status, 1, file)
    assert.match(result.stderr, /AssertionError/)
    writeFileSync(path, original)
  }
  copyFileSync(join(dist, 'assets', js), join(dist, 'devnet.mjs'))
  assert.match(check().stderr, /Unrecognized public asset devnet.mjs/)
})
