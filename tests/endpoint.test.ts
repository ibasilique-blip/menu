import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { menuEndpoint } from '../src/lib/menuEndpoint'

const live = new URL('https://ibasilique-blip.github.io/menu/')
const preview = new URL('http://127.0.0.1:4173/menu/')
const testUrl = 'https://separate-project.supabase.co'
const testKey = 'sb_publishable_test-only'

test('defaults require both a production build and the exact published menu location', () => {
  const endpoint = menuEndpoint(live, true)
  assert.equal(endpoint?.url, 'https://kuwdagjlwuxluxkhdvbk.supabase.co')
  assert.match(endpoint.publishableKey, /^sb_publishable_/)
  assert.deepEqual(menuEndpoint(new URL('index.html?from=shop#join=test', live), true), endpoint)
  assert.equal(menuEndpoint(live, false), null)
  for (const page of [
    preview, new URL('http://localhost:43123/menu/'), new URL('/', live),
    new URL('/menu/preview/', live), new URL('/menu-alternate/', live),
    new URL('http://ibasilique-blip.github.io/menu/'), new URL('https://ibasilique-blip.github.io:8443/menu/'),
    new URL('https://ibasilique-blip.github.io.example.test/menu/'),
  ]) {
    assert.equal(menuEndpoint(page, true), null)
    assert.equal(menuEndpoint(page, false), null)
  }
})

test('a missing, blank or partial pair never mixes with production defaults', () => {
  for (const page of [live, preview]) {
    assert.equal(menuEndpoint(page, true, testUrl), null)
    assert.equal(menuEndpoint(page, true, undefined, testKey), null)
    assert.equal(menuEndpoint(page, true, testUrl, '  '), null)
    assert.equal(menuEndpoint(page, true, '', testKey), null)
    assert.equal(menuEndpoint(page, true, '', ''), null)
  }
})

test('neither production URL nor production key can be reused by a test build or preview', () => {
  const production = menuEndpoint(live, true)!
  for (const prod of [false, true]) {
    assert.equal(menuEndpoint(preview, prod, production.url, production.publishableKey), null)
    assert.equal(menuEndpoint(preview, prod, testUrl, production.publishableKey), null)
    for (const url of [production.url, production.url.toUpperCase() + '/', production.url + ':8443', production.url + './']) {
      assert.equal(menuEndpoint(preview, prod, url, testKey), null)
    }
  }
  assert.equal(menuEndpoint(live, false, production.url, production.publishableKey), null)
})

test('an explicit separate project or loopback works with a publishable key', () => {
  for (const url of [testUrl, 'http://localhost:54321', 'http://127.0.0.1:54321', 'http://[::1]:54321']) {
    for (const prod of [false, true]) {
      assert.deepEqual(menuEndpoint(preview, prod, ' ' + url + '/ ', testKey + ' '), { url, publishableKey: testKey })
    }
  }
})

test('malformed endpoints, credentials, ordinary HTTP and non-publishable keys fail closed', () => {
  for (const url of ['invalid', 'ftp://localhost', 'http://db.example.test', 'http://localhost.example.test',
    'https://user:pass@db.example.test', testUrl + '/rest/v1', testUrl + '?token=value', testUrl + '#fragment']) {
    assert.equal(menuEndpoint(preview, false, url, testKey), null)
  }
  for (const key of ['sb_secret_example', 'service_role', 'eyJ.demo.token', 'sb_publishable_', 'sb_publishable_bad key']) {
    assert.equal(menuEndpoint(preview, false, testUrl, key), null)
  }
})
