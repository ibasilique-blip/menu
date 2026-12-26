import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

test('offline launch only serves compiled static files and never caches Supabase or other apps', async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'menu-offline-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  mkdirSync(join(cwd, 'dist/assets'), { recursive: true })
  for (const file of ['index.html', 'assets/app.js', 'assets/app.css', 'assets/font.woff2', 'assets/map.json', 'favicon.svg']) {
    writeFileSync(join(cwd, 'dist', file), 'test')
  }
  const build = () => {
    execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/offline.mjs', import.meta.url))], { cwd })
    return readFileSync(join(cwd, 'dist/sw.js'), 'utf8')
  }
  const worker = build()
  writeFileSync(join(cwd, 'dist/index.html'), 'new')
  assert.notEqual(build(), worker)
  const scope = 'https://example.test/menu/'
  const urls = new Set<string>()
  const events: Record<string, (e: unknown) => void> = {}
  const removed: string[] = []
  const cache = {
    addAll(files: Request[]) {
      for (const req of files) {
        assert.equal(req.credentials, 'omit')
        urls.add(req.url)
      }
    },
    match: (url: string) => urls.has(url) ? url : undefined,
  }
  let status = 0
  let calls = 0
  runInNewContext(worker, {
    URL, Request,
    self: {
      registration: { scope }, clients: { claim() {} },
      addEventListener(name: string, callback: (e: unknown) => void) { events[name] = callback },
    },
    caches: {
      open: async () => cache,
      keys: async () => ['weekly-menu:' + scope + ':old', 'another-site'],
      delete: async (id: string) => removed.push(id),
    },
    fetch: async () => {
      calls++
      if (!status) throw new Error('offline')
      return { status }
    },
  })
  for (const name of ['install', 'activate']) {
    let task: Promise<void> | undefined
    events[name]({ waitUntil(value: Promise<void>) { task = value } })
    await task
  }
  assert.equal(urls.size, 5)
  assert.deepEqual(removed, ['weekly-menu:' + scope + ':old'])
  const request = (url: string, mode = 'cors', method = 'GET', headers = new Headers()) => {
    let result: Promise<string> | undefined
    events.fetch({ request: { url, mode, method, headers }, respondWith(p: Promise<string>) { result = p } })
    return result
  }
  assert.equal(await request(scope + '?from=shop', 'navigate'), scope + 'index.html')
  assert.equal(await request(scope + 'assets/app.js'), scope + 'assets/app.js')
  status = 503
  assert.equal(await request(scope, 'navigate'), scope + 'index.html')
  for (status of [200, 403, 404]) {
    const result = await request(scope + 'index.html', 'navigate')
    assert.equal(JSON.stringify(result), JSON.stringify({ status }))
  }
  status = 502
  urls.delete(scope + 'index.html')
  const before = calls
  assert.equal(JSON.stringify(await request(scope, 'navigate')), '{"status":502}')
  assert.equal(calls, before + 1)
  assert.equal(request('https://example.test/other/', 'navigate'), undefined)
  assert.equal(request('https://db.example.test/rest/v1/menu_app_state'), undefined)
  assert.equal(request(scope + 'assets/map.json'), undefined)
  assert.equal(request(scope + 'assets/app.js', 'cors', 'POST'), undefined)
  assert.equal(request(scope + 'assets/app.js', 'cors', 'GET', new Headers({ authorization: 'test' })), undefined)
})
