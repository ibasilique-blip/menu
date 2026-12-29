import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { defaultState, exportState, MAX_IMPORT_BYTES } from '../src/lib/storage'

const server = JSON.stringify(defaultState)
const phone = exportState(defaultState)

function check(t: TestContext, ...copies: (string | null)[]) {
  const dir = mkdtempSync(join(tmpdir(), 'private-menu-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const paths = copies.map((raw, index) => {
    const file = join(dir, `private-copy-${index}.json`)
    if (raw !== null) writeFileSync(file, raw)
    return file
  })
  const result = spawnSync(process.execPath, [
    '--import', './scripts/register-tests.mjs', 'scripts/check-transfer.mjs', ...paths,
  ], { encoding: 'utf8' })
  assert.ifError(result.error)
  assert.doesNotMatch(result.stdout + result.stderr, /private-|secret|Минтай|pollock|cod|girlfriend|4500/)
  copies.forEach((raw, index) => {
    if (raw !== null) assert.ok(readFileSync(paths[index], 'utf8') === raw)
  })
  return result
}

test('preflight ignores export metadata and reports personal portion differences separately', t => {
  const second = exportState({ ...defaultState, personView: 'girlfriend' })
  const result = check(t, server, phone, second)
  assert.equal(result.status, 0)
  assert.equal(result.stderr, '')
  assert.deepEqual(result.stdout.trim().split('\n'), [
    'Сервер — предупреждений 0',
    'Телефон 1 — предупреждений 0, различий в общих полях 0, различий в порциях 0',
    'Телефон 2 — предупреждений 0, различий в общих полях 0, различий в порциях 1',
  ])
})

test('preflight counts changed shared fields per phone, not individual nested values', t => {
  const first = exportState({ ...defaultState, budgetCap: 4500, checkedShopping: ['apple', 'potato'] })
  const second = exportState({ ...defaultState, leftovers: [] })
  const result = check(t, server, first, second)
  assert.equal(result.status, 2)
  assert.equal(result.stderr, '')
  assert.match(result.stdout, /Телефон 1 .*общих полях 2/)
  assert.match(result.stdout, /Телефон 2 .*общих полях 1/)
})

test('a legacy warning alone requires review without exposing the ingredient or note', t => {
  const plan = structuredClone(defaultState)
  const day = plan.week!.days[2]
  day.lunchRecipeId = 'turkey-ptitim-soup'
  const clean = exportState(plan)
  day.mainSwaps.pollock = { toId: 'cod', customNote: 'secret' }
  const result = check(t, JSON.stringify(plan), exportState(plan), clean)
  assert.equal(result.status, 2)
  assert.equal(result.stderr, '')
  assert.match(result.stdout, /Сервер — предупреждений 1/)
  assert.match(result.stdout, /Телефон 1 — предупреждений 1, различий в общих полях 0/)
  assert.match(result.stdout, /Телефон 2 — предупреждений 0, различий в общих полях 0/)
})

test('bad input stops preflight without printing paths, partial counts or validation details', t => {
  for (const args of [
    [server, phone], [server, phone, null], ['{', phone, phone],
    [server, exportState({ ...defaultState, checkedShopping: ['secret'] }), phone],
    [server, phone, phone.padEnd(MAX_IMPORT_BYTES + 1)],
  ]) {
    const result = check(t, ...args)
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, /файл/)
  }
})
