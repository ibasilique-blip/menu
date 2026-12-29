import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../src/data', import.meta.url))
const files = readdirSync(root).filter((name) => name.endsWith('.ts'))
const text = files.map((name) => readFileSync(join(root, name), 'utf8')).join('\n')

const forbidden = [
  [/свинин/i, 'свинина'],
  [/(^|[^а-яё])лук([аеиоуы]?|ом|ами|ах)?([^а-яё]|$)/i, 'лук'],
  [/лимон/i, 'лимон'],
  [/кориц/i, 'корица'],
  [/йогурт/i, 'йогурт'],
  [/сметан/i, 'сметана'],
  [/петрушк/i, 'петрушка'],
  [/кинз/i, 'кинза'],
  [/сельдер/i, 'сельдерей'],
  [/айсберг/i, 'айсберг'],
  [/руккол/i, 'руккола'],
  [/духовк/i, 'духовка'],
  [/запек/i, 'запекание'],
  [/партнёрш/i, 'партнёрша'],
  [/печен/i, 'печень'],
  [/субпродукт/i, 'субпродукты'],
  [/сердеч/i, 'сердечки'],
  [/потрох/i, 'потроха'],
]

const problems = []
for (const [pattern, label] of forbidden) {
  if (pattern.test(text)) problems.push(`Найдено запрещённое: ${label}`)
}

for (const line of text.split('\n')) {
  if (/морков/i.test(line) && !/тёрт|тёрк/i.test(line)) {
    problems.push(`Морковь без пометки «тёртая»: ${line.trim()}`)
  }
}

const mainCount = (text.match(/type: 'main'/g) || []).length
const saladCount = (text.match(/type: 'salad'/g) || []).length
if (mainCount !== 41) problems.push(`Основных блюд: ${mainCount}, нужно 41`)
if (saladCount < 26 || saladCount > 28) problems.push(`Салатов: ${saladCount}, нужно 26–28`)

if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log(`Кулинарные правила соблюдены: 41 блюдо, ${saladCount} салатов, запрещённых продуктов нет.`)
