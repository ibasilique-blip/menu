import { Component, useEffect, useState, type ReactNode } from 'react'
import { importState } from './lib/storage'
import { changed, clearBinding, connect, Denied, deviceKey, NetworkError, queueKey, readBinding, remember, request, type Session } from './lib/device'
import { consumeFragment, parseCode } from './lib/accessKeys'

export type Account = Session & { storageKey: string; token: string; signOut: () => Promise<void>; check: () => Promise<void> }
type Active = { token: string; session: Session }

const button = 'min-h-12 rounded-full bg-[var(--green)] px-5 text-white disabled:opacity-60'
const input = 'mt-1 min-h-12 w-full rounded-xl border border-[var(--line)] bg-white px-3'

function Panel({ children }: { children: ReactNode }) {
  return <main className="mx-auto grid max-w-md gap-4 px-5 py-12">
    <h1 className="serif text-3xl">Меню на неделю</h1>{children}
  </main>
}

let initialCode = consumeFragment(location, history)

function Pair({ onConnected }: { onConnected: (binding: Active) => void }) {
  const [ticket, setTicket] = useState(initialCode)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const device = /iPhone|iPad|Android|Macintosh|Windows/.exec(navigator.userAgent)?.[0] ?? 'Браузер'

  return <Panel>
    <h2 className="serif text-2xl">{ticket ? 'Подключить устройство' : 'Войти в свой профиль'}</h2>
    <p>{ticket ? 'Приглашение получено. Подтвердите вход на этом устройстве.'
      : 'Откройте камеру телефона и наведите её на QR-код в настройках второго устройства. Или введите ключ ниже.'}</p>
    <form className="grid gap-4" onSubmit={async e => {
      e.preventDefault()
      if (busy) return
      const fields = new FormData(e.currentTarget)
      const code = ticket ?? parseCode(String(fields.get('code')))
      const name = String(fields.get('name')).trim()
      if (!code || !name) { setError('Проверьте код и название устройства.'); return }
      setBusy(true)
      setError('')
      try {
        const binding = await connect(code, name)
        initialCode = null
        onConnected(binding)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Не удалось подключиться.')
        setBusy(false)
      }
    }}>
      {!ticket && <label>Приглашение или резервный ключ
        <input name="code" className={input} required type="password" autoComplete="off" spellCheck={false} maxLength={96} />
      </label>}
      <label>Название устройства
        <input name="name" className={input} required maxLength={48} defaultValue={device} autoComplete="off" />
      </label>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className={button}>{busy ? 'Подключаем…' : 'Войти'}</button>
      {ticket && <button type="button" disabled={busy} className="min-h-11" onClick={() => {
        initialCode = null
        setTicket(null)
        setError('')
      }}>Ввести другой код</button>}
    </form>
    <p className="text-sm text-[var(--ink-soft)]">Для первого входа используйте личное приглашение владельца меню. Открывайте его только на своём устройстве.</p>
  </Panel>
}

function Recovery({ account }: { account: Account }) {
  const [message, setMessage] = useState('')
  const key = account.storageKey
  function recover(useBackup: boolean) {
    try {
      const raw = localStorage.getItem(key)
      const backup = useBackup ? localStorage.getItem(key + ':backup') : null
      if (useBackup && !backup) throw new Error('Нет резервной копии на этом устройстве.')
      const state = backup ? importState(backup) : null
      if (raw) localStorage.setItem(key + ':recovery:' + Date.now(), raw)
      if (state) {
        // Present the backup locally. No blind rewrite of the household on restart.
        localStorage.setItem(key + ':restore', backup!)
      }
      localStorage.removeItem(key)
      location.reload()
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Не удалось сохранить копию для восстановления.')
    }
  }
  return <Panel>
    <h2 className="serif text-2xl">Не удалось открыть сохранение</h2>
    <p>Перед повторной загрузкой мы отложим локальную очередь отдельно. Общая запись не изменится.</p>
    <button className={button} onClick={() => recover(true)}>Открыть копию до импорта</button>
    <button className={button} onClick={() => recover(false)}>Заново получить общее меню</button>
    <button className="min-h-11" onClick={() => void account.signOut().catch(e => setMessage(e instanceof Error ? e.message : 'Для выхода нужна сеть.'))}>Выйти</button>
    {message && <p role="alert">{message}</p>}
  </Panel>
}

class RecoveryBoundary extends Component<{ account: Account; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed ? <Recovery account={this.props.account} /> : this.props.children
  }
}

export default function Household({ children }: { children: (account: Account) => ReactNode }) {
  const [active, setActive] = useState<Active | null>()
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)

  useEffect(() => {
    let alive = true
    async function restore() {
      try {
        const cached = readBinding()
        if (!cached) { setActive(null); return }
        const { token, session } = cached
        try {
          const response = await request(token, 'session')
          if (alive) {
            initialCode = null
            setActive(remember(token, response))
          }
        } catch (e) {
          if (!alive) return
          if (e instanceof Denied) setActive(null)
          else if (e instanceof NetworkError && session && localStorage.getItem(queueKey(session))) {
            setActive({ token, session })
          } else throw e
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Браузер не сохранил данные входа.')
      }
    }
    function reset() { if (alive) { setError(''); setActive(null) } }
    function sync(e: StorageEvent) {
      if (!e.key || e.key === deviceKey) {
        // The connecting tab saves its token before POST. Other tabs must
        // not probe or clear that pending token before the server commits.
        const binding = readBinding()
        if (binding && !binding.session) return
        reset()
        void restore()
      }
    }
    function invite() {
      const code = consumeFragment(location, history)
      if (code && !readBinding()?.session) {
        initialCode = code
        retry(i => i + 1)
      }
    }
    window.addEventListener(changed, reset)
    window.addEventListener('storage', sync)
    window.addEventListener('hashchange', invite)
    void restore()
    return () => {
      alive = false
      window.removeEventListener(changed, reset)
      window.removeEventListener('storage', sync)
      window.removeEventListener('hashchange', invite)
    }
  }, [attempt])

  if (active === undefined) return <Panel>
    <p role="status">{error || 'Открываем меню…'}</p>
    {error && <button className={button} onClick={() => { setError(''); retry(v => v + 1) }}>Повторить</button>}
  </Panel>
  if (!active) return <Pair key={attempt} onConnected={setActive} />

  const { session, token } = active
  const account: Account = {
    ...session, token, storageKey: queueKey(session),
    async signOut() {
      await request(token, 'logout')
      clearBinding(token)
    },
    async check() {
      setActive(remember(token, await request(token, 'session')))
    },
  }
  return <RecoveryBoundary key={session.id} account={account}>{children(account)}</RecoveryBoundary>
}
