import { useEffect, useRef, useState } from 'react'
import { finishLegacy, inspectLegacy, type LegacyReview } from './lib/legacy'
import { downloadRaw, STORAGE_KEY, type PersistedState } from './lib/storage'
import type { SyncQueue } from './lib/syncQueue'

function Review({ review, queue, close }: {
  review: LegacyReview
  queue: SyncQueue
  close: (done: boolean) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [selected, select] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const node = ref.current!
    node.showModal()
    return () => node.close()
  }, [])

  async function finish(ids: string[]) {
    if (busy) return
    setBusy(true)
    try {
      await finishLegacy(review, ids, queue, localStorage)
      close(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сверить данные.')
      setBusy(false)
    }
  }

  return <dialog ref={ref} aria-labelledby="legacy-title" className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md rounded-2xl bg-[var(--paper)] p-5 text-[var(--ink)] backdrop:bg-black/40"
    onCancel={e => { e.preventDefault(); if (!busy) close(false) }}>
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="legacy-title" className="serif text-2xl">Копия до входа</h2>
        <button type="button" disabled={busy} className="min-h-11 text-[var(--green)]" onClick={() => close(false)}>Закрыть</button>
      </div>
      <p>Старая копия останется в этом браузере. Дата последней синхронизации неизвестна.</p>
      {review.error && <p role="alert" className="break-words">Не удалось сравнить меню. {review.error} Вы можете скачать исходный файл.</p>}
      {review.warnings.length > 0 && <div role="alert" className="grid max-h-[24dvh] gap-2 overflow-auto text-sm">
        {review.warnings.map(warning => <p key={warning}>{warning}</p>)}
      </div>}
      {review.changes.length > 0 && <dl className="max-h-[32dvh] overflow-auto text-sm">
        {review.changes.map(({ label, local, remote }, i) => <div className="break-words border-b border-[var(--line)] py-2" key={i}>
          <dt className="font-semibold">{label}</dt>
          <dd>До входа — {local}</dd><dd>В общем меню — {remote}</dd>
        </div>)}
      </dl>}
      {review.additions.length > 0 && <fieldset disabled={busy}>
        <legend>Какие покупки отметить в общем списке?</legend>
        {review.additions.map(({ ingredientId, name }) =>
          <label key={ingredientId} className="flex min-h-11 items-center gap-2">
            <input type="checkbox" className="size-5 accent-[var(--green)]" checked={selected.includes(ingredientId)}
              onChange={e => select(e.target.checked ? [...selected, ingredientId] : selected.filter(id => id !== ingredientId))} />
            {name}
          </label>)}
        <button type="button" className="min-h-12 w-full rounded-full bg-[var(--green)] px-4 text-white disabled:opacity-50"
          disabled={!selected.length} onClick={() => void finish(selected)}>Добавить отметки ({selected.length})</button>
      </fieldset>}
      {error && <p role="alert">{error}</p>}
      <button type="button" className="min-h-12 rounded-full border border-[var(--line)]" disabled={busy}
        onClick={() => void finish([])}>Оставить общее меню без изменений</button>
      {!review.error && <p className="text-sm text-[var(--ink-soft)]">Чтобы перенести меню, скачайте исходный файл и откройте его в настройках через «Загрузить JSON».</p>}
      <button type="button" className="min-h-11 text-[var(--green)]" onClick={() => downloadRaw(review.raw, 'menu-before-login.json')}>Скачать старую копию</button>
    </div>
  </dialog>
}

export default function LegacyNotice({ state, queue, ready }: {
  state: PersistedState
  queue: SyncQueue
  ready: boolean
}) {
  const [notice, setNotice] = useState<LegacyReview | null>(null)
  const [review, setReview] = useState<LegacyReview | null>(null)
  useEffect(() => {
    if (!ready || review) return
    let request = 0
    function refresh(event?: StorageEvent) {
      if (event?.key && event.key !== STORAGE_KEY && !event.key.startsWith(queue.key + ':')) return
      const seq = ++request
      void inspectLegacy(queue, localStorage, { includeUnreadable: true }).then(value => {
        if (seq === request) setNotice(value)
      })
    }
    refresh()
    window.addEventListener('storage', refresh)
    return () => { request++; window.removeEventListener('storage', refresh) }
  }, [ready, state, queue, review])

  if (review && review.key === queue.key) {
    return <Review review={review} queue={queue} close={done => { if (done) setNotice(null); setReview(null) }} />
  }
  if (!ready || !notice || notice.key !== queue.key || notice.shared !== state) return null
  return <aside className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--green-soft)] px-4 py-2 text-sm">
    <p>{notice.error ? 'Не удалось прочитать старую копию меню в этом браузере.'
      : notice.warnings.length ? 'В старой копии остались замены или заметки для прежних блюд.'
        : 'В этом браузере осталась другая версия меню.'}</p>
    <button type="button" className="min-h-11 font-semibold text-[var(--green)]" onClick={() => setReview(notice)}>
      {notice.error || !notice.changes.length ? 'Подробнее' : 'Сравнить'}
    </button>
  </aside>
}
