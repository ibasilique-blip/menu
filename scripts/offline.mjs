import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

// Include only the compiled interface. Never discover resources from requests,
// cache session endpoints or use any credentials to populate the cache.
const files = ['index.html', 'favicon.svg', ...readdirSync('dist/assets').sort()
  .filter(name => /\.(?:js|css|woff2?)$/.test(name)).map(name => 'assets/' + name)]
const worker = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8')
const hash = createHash('sha256').update(worker)
for (const file of files) hash.update(file).update(readFileSync('dist/' + file))
const manifest = { files, version: hash.digest('hex').slice(0, 20) }
writeFileSync('dist/sw.js', worker.replace('/* BUILD_MANIFEST */ null', JSON.stringify(manifest)))
