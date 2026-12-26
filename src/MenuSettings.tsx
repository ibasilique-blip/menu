import Devices from './Devices'
import { profile } from './lib/accessKeys'
import { useEffect, useRef, useState } from 'react'
import type { Account } from './Household'
import { compareMenus, type Difference } from './lib/menuDiff'
import type { Choice } from './lib/reconcile'
import { defaultState, exportState, importState, MAX_IMPORT_BYTES, type PersistedState } from './lib/storage'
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
      <p className="text-sm">Выбор относится ко всем различиям выше. Остальные правки сохранятся. Копия этого устройства останется в настройках.</p>
      <button className={primary} onClick={() => onResolve('local')}>Оставить с этого устройства</button>
      <button className={secondary} onClick={() => onResolve('remote')}>Принять из общего меню</button>
    </div>
  </dialog>
}

function download(state: PersistedState) {
  const url = URL.createObjectURL(new Blob([exportState(state)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'menu-na-nedelyu.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

type Preview = { title: string; next: PersistedState }
function readRecovery(key: string) {
  try {
    const raw = localStorage.getItem(key)
    return { error: '', preview: raw ? { title: 'Резервная копия', next: importState(raw) } : null }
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
  const [recovery] = useState(() => readRecovery(restoreKey))
  const [preview, setPreview] = useState<Preview | null>(recovery.preview)
  const [error, setError] = useState(recovery.error)
  const [access, setAccess] = useState(openAccess)
  const [reading, setReading] = useState(false)
  const changes = preview ? compareMenus(state, preview.next) : []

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
      const next = importState(await file.text())
      setPreview({ title: 'Импорт меню', next })
    } catch (e) { fail(e) }
    finally { setReading(false) }
  }

  function apply() {
    if (!preview) return
    if (!queue.edit(preview.next, { backup: true })) {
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
        {changes.length ? <>
          <p>После синхронизации изменения увидят оба участника. Перед заменой сохраним текущую копию в этом браузере.</p>
          <Comparison changes={changes} right="После замены" />
          <button className={primary} onClick={apply}>Применить изменения</button>
        </> : <p>Меню и настройки совпадают. Заменять данные не нужно.</p>}
        <button className={secondary} onClick={() => { setPreview(null); setError('') }}>Отмена</button>
      </> : <>
        <p className="break-words text-sm">{profile(account.slot)} · {account.name}</p>
        <button className={primary} onClick={() => { setAccess(true); setError('') }}>QR-код и устройства</button>
        {!account.recovery && <p className="text-sm">Откройте «QR-код и устройства» и сохраните личный резервный ключ.</p>}
        <button className={secondary} onClick={() => download(state)}>Скачать JSON</button>
        <input type="file" accept=".json,application/json" ref={input} hidden onChange={e => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) void openFile(file)
        }} />
        <button className={secondary} disabled={reading} onClick={() => input.current?.click()}>
          {reading ? 'Проверяем файл…' : 'Загрузить JSON'}
        </button>
        <button className={secondary} disabled={reading} onClick={() => {
          setError('')
          try {
            const next = queue.backup()
            if (!next) throw new Error('На этом устройстве пока нет резервной копии.')
            setPreview({ title: 'Резервная копия', next })
          } catch (e) { fail(e) }
        }}>Открыть резервную копию</button>
        <button className="min-h-11 text-[var(--terracotta)]" disabled={reading} onClick={() => {
          setError('')
          setPreview({ title: 'Исходное меню', next: defaultState })
        }}>Вернуть исходное меню</button>
      </>}
      {error && <p role="alert" className="break-words text-[var(--terracotta)]">{error}</p>}
    </div>
  </dialog>
}
