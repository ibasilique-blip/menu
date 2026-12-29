// Owner-only, on a trusted computer. Never run this in public CI for a real
// household. Only the digest goes to SQL. The QR and bearer code stay local.
import { randomBytes, createHash } from 'node:crypto'
import { writeFileSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import QRCode from 'qrcode'

const output = process.argv[2]
if (!output || !isAbsolute(output) || !output.endsWith('.html')) {
  throw new Error('Укажите абсолютный путь для закрытого HTML-файла вне репозитория.')
}
const repo = realpathSync(fileURLToPath(new URL('..', import.meta.url)))
const target = join(realpathSync(dirname(output)), basename(output))
if (!relative(repo, target).startsWith('..' + (process.platform === 'win32' ? '\\' : '/'))) {
  throw new Error('Приглашения нельзя сохранять в репозитории.')
}
const code = randomBytes(24).toString('hex')
const link = 'https://ibasilique-blip.github.io/menu/#join=' + code
const svg = await QRCode.toString(link, { type: 'svg', margin: 4, errorCorrectionLevel: 'Q' })
const html = `<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Меню · Первое подключение</title>
<style>body{font:17px/1.5 system-ui;background:#f3eee6;color:#241c16;margin:4vh auto;max-width:460px;padding:20px}svg{display:block;width:90%;max-width:330px;margin:1.2em auto}h1{font:36px Georgia;color:#16382a}a{display:block;text-align:center;border-radius:50px;background:#1e4a38;padding:14px;color:white;text-decoration:none}code{overflow-wrap:anywhere;user-select:all}summary{cursor:pointer}small{display:block;margin-top:1em}</style>
<h1>Меню · Дмитрий</h1>
<p>Отсканируйте QR-код камерой своего телефона и нажмите «Войти». Если хотите использовать этот браузер, откройте ссылку ниже.</p>
${svg}
<a href="${link}" rel="noreferrer">Войти на этом устройстве</a>
<p>Это личное одноразовое приглашение на 48 часов с момента активации. Не пересылайте его. После входа удалите этот файл.</p>
<details><summary>Ввести код вручную</summary><code>${code.toUpperCase().match(/.{6}/g).join('-')}</code></details>
<small>В настройках откройте «QR-код и устройства», создайте резервный ключ и покажите девушке отдельный QR для её профиля.</small></html>`
writeFileSync(target, html, { flag: 'wx', mode: 0o600 })
console.log(createHash('sha256').update(code).digest('hex'))
