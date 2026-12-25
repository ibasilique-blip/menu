// Compiled by offline.mjs after Vite has assigned content hashes.
const manifest = /* BUILD_MANIFEST */ null
const root = self.registration.scope
const prefix = 'weekly-menu:' + root + ':'
const name = prefix + manifest.version
const urls = new Set(manifest.files.map(path => new URL(path, root).href))
const index = new URL('index.html', root).href

self.addEventListener('install', event => {
  event.waitUntil(caches.open(name).then(cache => cache.addAll(
    [...urls].map(url => new Request(url, { cache: 'reload', credentials: 'omit' })),
  )))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== name) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET' || req.headers.has('authorization')) return
  const url = new URL(req.url)
  const path = url.origin + url.pathname
  const navigation = req.mode === 'navigate' && (path === root || path === index)
  if (!navigation && !urls.has(req.url)) return
  event.respondWith((async () => {
    // Prefer the latest site while online. The last complete release remains
    // available once all tabs close, even during a network outage.
    if (navigation) {
      try { return await fetch(req) } catch { /* fall back to installed index */ }
    }
    const cache = await caches.open(name)
    return await cache.match(navigation ? index : req.url) ?? fetch(req)
  })())
})
