// Run the real release UI with a synthetic household, isolated browser profile
// and no live connections. The injected fixture exists only in a temporary build.
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { build, preview } from 'vite'
import { defaultState, STORAGE_KEY } from '../src/lib/storage.ts'

async function exercise(key, state) {
  const doc = document.documentElement
  let revision = 0
  const session = {
    id: crypto.randomUUID(), topic: crypto.randomUUID(), household: 'default',
    slot: 1, name: 'Test phone', recovery: true,
  }
  localStorage.setItem(key, JSON.stringify({ token: 'a'.repeat(64), session }))
  window.fetch = async (url, options) => {
    if (String(url) !== 'https://preview.invalid/rest/v1/rpc/menu_device') throw new Error('Unexpected URL')
    const { p_action: action, p_data: data } = JSON.parse(options.body)
    if (action === 'session') return Response.json(session)
    if (action === 'read') return Response.json({ revision, state })
    if (action !== 'save' || revision !== data.revision) throw new Error('Unexpected action')
    state = data.state
    return Response.json({ status: 'applied', state, revision: ++revision })
  }
  async function wait(label, ready) {
    doc.dataset.check = label
    for (let i = 0; i < 150; i++) {
      if (ready()) return
      await new Promise(resolve => setTimeout(resolve, 20))
    }
    throw new Error(label)
  }
  const button = text => [...document.querySelectorAll('button')].find(el =>
    el.textContent.trim() === text || el.getAttribute('aria-label') === text)
  async function click(text) {
    await wait(text, () => button(text) && !button(text).disabled)
    button(text).click()
  }
  const sample = 'Посмотреть пример 22–28 декабря'
  const apply = 'Применить изменения'
  await wait('read original', () => button('Скачать оригинал') && button('Настройки'))
  if (button('Меню 22–28 дек (из остатков)') || button(sample)) throw new Error('Direct reset')
  await click('Настройки')
  await click(sample)
  await wait('shared warning', () => document.querySelector('dialog[open]')?.textContent.includes('обоих участников'))
  await click('Отмена')
  await click(sample)
  if (revision !== 0 || !state.checkedShopping.includes('tomato')) throw new Error('Preview mutated server')
  await click(apply)
  await wait('confirmed replacement', () => revision === 1 && !state.checkedShopping.length && state.leftovers.length > 0)
  await click('Настройки')
  await click('Открыть копию до замены')
  await click(apply)
  await wait('restored', () => revision === 2 && state.checkedShopping.includes('tomato') && !state.leftovers.length)
  const meal = 'Тушёное бедро индейки с шампиньонами, тимьяном и картофелем'
  await wait('recipe visible', () => button(meal))
  await click(meal)
  await click('Изменить · Бедро индейки')
  const field = () => document.querySelector('#ingredient-quantity')
  await wait('half batch', () => field()?.value === '410')
  function typeQuantity(value) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field(), value)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  }
  typeQuantity('300')
  await click('Сохранить')
  const meat = () => state.week.days[0].mainSwaps['turkey-thigh']
  await wait('amount saved', () => meat()?.amount === 600 && !meat().toId)
  await click('Изменить · Бедро индейки')
  const chicken = () => [...document.querySelectorAll('dialog[open] button')].find(el => el.textContent.includes('Филе куриного бедра'))
  await wait('chicken choice', chicken)
  chicken().click()
  await wait('replacement default', () => field()?.value === '410')
  typeQuantity('320,5')
  await click('Сохранить')
  await wait('swap saved', () => meat()?.toId === 'chicken-thigh' && meat().amount === 641)
  await click('Режим готовки')
  await wait('cooking amount and instructions', () => button('Выйти из готовки') &&
    document.body.textContent.includes('Филе куриного бедра — 320,5 г') && document.body.textContent.includes('74 °C'))
  await click('Выйти из готовки')
  await click('Изменить · Филе куриного бедра')
  await wait('saved choice and quantity', () => field()?.value === '320,5')
  await click('Закрыть без сохранения')
  await wait('cancel unchanged', () => !field() && meat()?.amount === 641)
  await click('Изменить · Филе куриного бедра')
  await click('По рецепту · 410 г')
  await click('Сохранить')
  await wait('default amount without losing choice', () => meat()?.toId === 'chicken-thigh' && meat().amount === undefined)
  await click('Изменить · Филе куриного бедра')
  const revert = () => [...document.querySelectorAll('dialog[open] button')].find(el => el.textContent.includes('Вернуть исходный продукт'))
  await wait('original product button', revert)
  revert().click()
  await click('Сохранить')
  await wait('reverted', () => !meat() && state.checkedShopping.includes('tomato'))
  await click('Изменить · Соль')
  await wait('quantity on note-only line', field)
  typeQuantity('0')
  await wait('invalid zero cannot save', () => button('Сохранить')?.disabled && field()?.getAttribute('aria-invalid') === 'true')
  typeQuantity('0,4')
  await click('Сохранить')
  await wait('seasoning saved', () => state.week.days[0].mainSwaps.salt?.amount === 0.8 && !meat())
  doc.dataset.check = 'passed'
}

const dir = await mkdtemp(join(tmpdir(), 'menu-preview-'))
const outDir = join(dir, 'dist')
let server
try {
  process.env.VITE_SUPABASE_URL = 'https://preview.invalid'
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test-only'
  await build({ build: { outDir }, logLevel: 'error' })
  const state = structuredClone(defaultState)
  state.week.days[0].recipeId = 'turkey-mushrooms-mc'
  state.week.days[0].lunchRecipeId = 'ukha-pollock'
  state.checkedShopping = ['tomato']
  state.leftovers = []
  state.week.days[2].lunchRecipeId = 'turkey-ptitim-soup'
  state.week.days[2].mainSwaps.pollock = { toId: 'cod', amountRatio: 1 }
  const key = STORAGE_KEY + ':device:preview.invalid'
  const script = '(' + exercise.toString() + ')(' + JSON.stringify(key) + ',' + JSON.stringify(state) + ')'
  const html = join(outDir, 'index.html')
  const original = await readFile(html, 'utf8')
  await writeFile(html, original.replace('</body>', () => '<script>' + script + '</script></body>'))
  server = await preview({
    build: { outDir }, logLevel: 'error',
    preview: { host: '127.0.0.1', port: 0, headers: { 'Content-Security-Policy': "connect-src 'none'; worker-src 'none'" } },
  })
  const { stdout } = await promisify(execFile)(process.env.CHROME_BIN || 'google-chrome', [
    '--headless', '--disable-background-networking', '--no-first-run', '--user-data-dir=' + join(dir, 'profile'),
    '--window-size=390,844', '--virtual-time-budget=12000', '--dump-dom', server.resolvedUrls.local[0],
  ], { timeout: 30000 })
  const result = stdout.match(/<html[^>]*data-check="([^"]+)"/)?.[1]
  if (result !== 'passed') throw new Error('Preview check stopped at ' + (result ?? 'startup'))
  console.log('Browser passed: legacy notice, shared preview, cancel, restore, quantities, substitutions and cook mode.')
} finally {
  await server?.close()
  await rm(dir, { recursive: true, force: true, maxRetries: 3 })
}
