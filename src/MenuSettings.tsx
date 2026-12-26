import Devices from './Devices'
import { profile } from './lib/accessKeys'
import { useEffect, useRef, useState } from 'react'
import type { Account } from './Household'
import { compareMenus, type Difference } from './lib/menuDiff'
import type { Choice } from './lib/reconcile'
import { defaultState, downloadRaw, exportState, importState, leftoverPresetState, MAX_IMPORT_BYTES, previewImport, type PersistedState } from './lib/storage'
import type { SyncQueue } from './lib/syncQueue'

const primary = 'min-h-12 w-full rounded-full bg-[var(--green)] px-4 text-white disabled:opacity-60'
const secondary = 'min-h-12 w-full rounded-full border border-[var(--line)] px-4'
const dialog = 'm-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md rounded-2xl bg-[var(--paper)] p-5 text-[var(--ink)] backdrop:bg-black/40'

function useModal() {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = ref.current!
    node.showModal()
    return () => node.close()
  }, [])
  return ref
}

function Comparison({ changes, right }: { changes: Difference[]; right: string }) {
  return <dl className="max-h-[40dvh] overflow-auto text-sm">
    {changes.map(({ label, local, remote }, index) => (
      <div key={index} className="border-b border-[var(--line)] py-2 break-words">
        <dt className="font-semibold">{label}</dt>
        <dd>На устройстве — {local}</dd>
        <dd>{right} — {remote}</dd>
      </div>
    ))}
  </dl>
}

export function ConflictDialog({ conflicts, message, onResolve }: {
  conflicts: Difference[]
  message: string
  onResolve: (choice: Choice) => void
}) {
  const ref = useModal()
  return <dialog ref={ref} className={dialog} aria-labelledby="conflict-title" onCancel={e => e.preventDefault()}>
    <div className="grid gap-3">
      <h2 className="serif text-2xl" id="conflict-title">Какую версию оставить?</h2>
      <p role="alert">{message}</p>
      <Comparison changes={conflicts} right="В общем меню" />
      <p className="text-sm">Выбор относится ко всем различиям выше. Остальные правки сохранятся. Обе версии последнего конфликта останутся в настройках этого устройства.</p>
      <button className={primary} onClick={() => onResolve('local')}>Оставить с этого устройства</button>
      <button className={secondary} onClick={() => onResolve('remote')}>Принять из общего меню</button>
    </div>
  </dialog>
}

type Preview = { title: string; reviewed: PersistedState; next: PersistedState; warnings?: string[] }
function readRecovery(key: string, reviewed: PersistedState) {
  try {
    const raw = localStorage.getItem(key)
    return { error: '', preview: raw ? { title: 'Резервная копия', reviewed, next: importState(raw) } : null }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Не удалось прочитать копию.', preview: null }
  }
}

export function MenuSettings({ account, state, queue, onClose, onApplied, openAccess }: {
  openAccess: boolean
  account: Account
  state: PersistedState
  queue: SyncQueue
  onClose: () => void
  onApplied: () => void
}) {
  const ref = useModal()
  const input = useRef<HTMLInputElement>(null)
  const restoreKey = account.storageKey + ':restore'
  const [recovery] = useState(() => readRecovery(restoreKey, state))
  const [preview, setPreview] = useState<Preview | null>(recovery.preview)
  const [error, setError] = useState(recovery.error)
  const [access, setAccess] = useState(openAccess)
  const [reading, setReading] = useState(false)
  const changes = preview ? compareMenus(preview.reviewed, preview.next) : []
  const transfer = queue.transferCopy
  const conflictCopies = !!localStorage.getItem(account.storageKey + ':conflict')

  function inspect(kind: 'import' | 'conflict' | 'shared', title: string) {
    setError('')
    try {
      const next = queue.backup(kind)
      if (!next) throw new Error('На этом устройстве пока нет резервной копии.')
      setPreview({ title, reviewed: state, next })
    } catch (e) { fail(e) }
  }

  function fail(e: unknown) {
    setError(e instanceof Error ? e.message : 'Не удалось прочитать сохранение.')
  }

  function close() {
    localStorage.removeItem(restoreKey)
    onClose()
  }

  async function openFile(file: File) {
    setError('')
    setReading(true)
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new Error('Максимальный размер файла — 2 МБ.')
      const { state: next, warnings } = previewImport(await file.text())
      setPreview({ title: 'Импорт меню', reviewed: state, next, warnings })
    } catch (e) { fail(e) }
    finally { setReading(false) }
  }

  function apply() {
    if (!preview) return
    if (!queue.replace(preview.reviewed, preview.next)) {
      setError(queue.get().message || 'Не удалось сохранить изменения.')
      return
    }
    localStorage.removeItem(restoreKey)
    onApplied()
  }

  return <dialog ref={ref} className={dialog} aria-labelledby="settings-title" onCancel={close}>
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="serif text-2xl" id="settings-title">{access ? 'Профили и устройства' : preview?.title ?? 'Настройки'}</h2>
        <button type="button" onClick={close} className="min-h-11 text-[var(--green)]">Закрыть</button>
      </div>
      {access ? <Devices account={account} pending={queue.get().pending} onBack={() => setAccess(false)} /> : preview ? <>
        {!!preview.warnings?.length && <div role="alert" className="max-h-[25dvh] overflow-auto text-sm">
          <p>Эти данные останутся только в исходном файле. Сохраните его.</p>
          {preview.warnings.map((warning, i) => <p key={i}>{warning}</p>)}
        </div>}
        {changes.length ? <>
          <p>Вы замените общее меню для обоих участников. В этом браузере останется копия перед последней заменой.</p>
          <Comparison changes={changes} right="После замены" />
          <button className={primary} onClick={apply}>Применить изменения</button>
        </> : <p>Меню и настройки совпадают. Заменять данные не нужно.</p>}
        <button className={secondary} onClick={() => { setPreview(null); setError('') }}>Отмена</button>
      </> : <>
        <p className="break-words text-sm">{profile(account.slot)} · {account.name}</p>
        <button className={primary} onClick={() => { setAccess(true); setError('') }}>QR-код и устройства</button>
        {!account.recovery && <p className="text-sm">Откройте «QR-код и устройства» и сохраните личный резервный ключ.</p>}
        <button className={secondary} onClick={() => downloadRaw(exportState(state), 'menu-na-nedelyu.json')}>Скачать JSON</button>
        {transfer && <button className={secondary} onClick={() => downloadRaw(transfer.raw, 'menu-original.json')}>Скачать оригинал до переноса</button>}
        <input type="file" accept=".json,application/json" ref={input} hidden onChange={e => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) void openFile(file)
        }} />
        <button className={secondary} disabled={reading} onClick={() => input.current?.click()}>
          {reading ? 'Проверяем файл…' : 'Загрузить JSON'}
        </button>
        <button className={secondary} disabled={reading} onClick={() => inspect('import', 'Копия до замены')}>Открыть копию до замены</button>
        {conflictCopies && <>
          <p className="text-sm">До решения последнего конфликта</p>
          <button className={secondary} disabled={reading} onClick={() => inspect('conflict', 'На устройстве до конфликта')}>Копия с этого устройства</button>
          <button className={secondary} disabled={reading} onClick={() => inspect('shared', 'Общее меню до конфликта')}>Копия общего меню</button>
        </>}
        <button className={secondary} disabled={reading} onClick={() => {
          setError('')
          setPreview({ title: 'Пример 22–28 декабря', reviewed: state, next: leftoverPresetState(state) })
        }}>Посмотреть пример 22–28 декабря</button>
        <button className="min-h-11 text-[var(--terracotta)]" disabled={reading} onClick={() => {
          setError('')
          setPreview({ title: 'Исходное меню', reviewed: state, next: defaultState })
        }}>Вернуть исходное меню</button>
      </>}
      {error && <p role="alert" className="break-words text-[var(--terracotta)]">{error}</p>}
    </div>
  </dialog>
}
