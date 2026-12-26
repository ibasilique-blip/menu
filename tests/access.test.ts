import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { consumeFragment, fingerprint, formatted, inviteURL, parseCode, randomSecret } from '../src/lib/accessKeys'

test('QR points at the application, with no query or credential in the HTTP request', () => {
  const code = randomSecret(24)
  const url = new URL(inviteURL('https://example.org/menu/?old=1#stale', code))
  assert.equal(url.pathname, '/menu/')
  assert.equal(url.search, '')
  assert.equal(url.hash, '#join=' + code)
  let clean = ''
  const history = { replaceState(_: unknown, _title: string, path?: string | URL | null) { clean = String(path) } }
  assert.equal(consumeFragment(url, history), code)
  assert.equal(clean, '/menu/')
  url.hash = '#join=short'
  assert.equal(consumeFragment(url, history), null)
})

test('manual and scanned codes agree and a persistent device token is never an invitation', async () => {
  const code = randomSecret(24)
  assert.equal(parseCode(' ' + formatted(code) + ' '), code)
  assert.equal(parseCode(randomSecret(32)), null)
  assert.equal(parseCode(''), null)
  assert.equal(parseCode('https://other.invalid/#join=' + code), null)
  assert.equal(parseCode(code.slice(2)), null)
  assert.notEqual(randomSecret(32), randomSecret(32))
  assert.match(await fingerprint(code), /^[0-9a-f]{64}$/)
  await assert.rejects(fingerprint('invalid'))
})

test('private bootstrap is owner-only, non-overwriting and only prints the digest used by the server', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'menu-qr-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const target = join(dir, 'demo.html')
  const generate = () => execFileSync(process.execPath, ['scripts/first-access.mjs', target],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const hash = generate()
  assert.match(hash, /^[0-9a-f]{64}$/)
  const html = readFileSync(target, 'utf8')
  const code = html.match(/#join=([0-9a-f]{48})"/)?.[1]
  assert.ok(code)
  assert.equal(await fingerprint(code), hash)
  assert.match(html, /<svg/)
  assert.doesNotMatch(html, /<script|<img/i)
  if (process.platform !== 'win32') assert.equal(statSync(target).mode & 0o777, 0o600)
  assert.throws(generate)
  assert.ok(readFileSync(target, 'utf8') === html)
})
