// Local, read-only check. Never print filenames, validation details or values.
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, relative, sep } from 'node:path'
import { same } from '../src/lib/reconcile.ts'
import { MAX_IMPORT_BYTES, previewImport } from '../src/lib/storage.ts'

const repo = realpathSync(new URL('..', import.meta.url))
const labels = ['Сервер', 'Телефон 1', 'Телефон 2']

function readCopy(file) {
  const path = realpathSync(file)
  const location = relative(repo, path)
  if (!isAbsolute(location) && !location.startsWith('..' + sep)) throw new Error()
  const info = statSync(path)
  if (!info.isFile() || info.size > MAX_IMPORT_BYTES) throw new Error()
  const raw = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path))
  return previewImport(raw)
}

function check(files) {
  if (files.length !== labels.length) {
    console.error('Укажите три файла JSON вне репозитория в порядке «сервер, телефон 1, телефон 2».')
    return 1
  }
  const copies = []
  for (const [index, file] of files.entries()) {
    try {
      copies.push(readCopy(file))
    } catch {
      console.error(`${labels[index]} — проверьте файл меню. Нужен корректный JSON до 2 МБ вне репозитория.`)
      return 1
    }
  }

  const [server, ...phones] = copies
  const shared = Object.keys(server.state).filter(key => key !== 'personView')
  let review = server.warnings.length > 0
  console.log(`${labels[0]} — предупреждений ${server.warnings.length}`)
  for (const [index, { state, warnings }] of phones.entries()) {
    const count = shared.filter(key => !same(state[key], server.state[key])).length
    const portions = Number(state.personView !== server.state.personView)
    console.log(`${labels[index + 1]} — предупреждений ${warnings.length}, различий в общих полях ${count}, различий в порциях ${portions}`)
    if (count || warnings.length) review = true
  }
  return review ? 2 : 0
}

process.exitCode = check(process.argv.slice(2))
