import { Component, useEffect, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { getSupabaseClient, SUPABASE_URL } from './lib/supabaseClient'
import { importState, STORAGE_KEY } from './lib/storage'

export type Account = { household: string; storageKey: string; email: string; signOut: () => void }

const button = 'min-h-12 rounded-full bg-[var(--green)] px-5 text-white disabled:opacity-60'
const input = 'mt-1 min-h-12 w-full rounded-xl border border-[var(--line)] bg-white px-3'

function Panel({ children }: { children: ReactNode }) {
  return <main className="mx-auto grid max-w-md gap-4 px-5 py-12">
    <h1 className="serif text-3xl">Меню на неделю</h1>{children}
  </main>
}

function SignIn() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return <Panel>
    <p>Войдите в свою учётную запись, чтобы открыть общее меню.</p>
    <form className="grid gap-4" onSubmit={async event => {
      event.preventDefault()
      if (busy) return
      const fields = new FormData(event.currentTarget)
      setBusy(true)
      setError('')
      try {
        const { error } = await getSupabaseClient().auth.signInWithPassword({
          email: String(fields.get('email')).trim(), password: String(fields.get('password')),
        })
        if (error) setError('Не получилось войти. Проверьте почту, пароль и подключение.')
      } catch {
        setError('Проверьте подключение и повторите вход.')
      } finally { setBusy(false) }
    }}>
      <label>Электронная почта<input className={input} type="email" required autoComplete="username" name="email" /></label>
      <label>Пароль<input className={input} type="password" required autoComplete="current-password" name="password" /></label>
      {error && <p role="alert">{error}</p>}
      <button className={button} disabled={busy}>{busy ? 'Входим…' : 'Войти'}</button>
    </form>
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
    <button className="min-h-11" onClick={account.signOut}>Выйти</button>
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

function Membership({ user, children }: { user: User; children: (account: Account) => ReactNode }) {
  const [home, setHome] = useState('')
  const [message, setMessage] = useState('')
  const [attempt, retry] = useState(0)
  const prefix = `${STORAGE_KEY}:private:${new URL(SUPABASE_URL).host}:${user.id}`
  const last = prefix + ':membership'
  useEffect(() => {
    let alive = true
    let request = 0
    const verify = async () => {
      const current = ++request
      try {
        if (!navigator.onLine) throw new Error('Нет связи')
        const { data, error, status } = await getSupabaseClient().from('menu_household_members')
          .select('household_id').eq('user_id', user.id).maybeSingle()
        if (!alive || request !== current) return
        if (error && status === 0) throw error
        if (error || !data?.household_id) {
          setHome('')
          setMessage(error ? 'Не удалось проверить доступ к дому. Повторите вход.' : 'Учётная запись пока не подключена к дому.')
          localStorage.removeItem(last)
          return
        }
        localStorage.setItem(last, data.household_id)
        setHome(data.household_id)
        setMessage('')
      } catch {
        if (!alive || request !== current) return
        let cached: string | null = null
        try { cached = localStorage.getItem(last) } catch { /* storage unavailable */ }
        // A remembered membership is only a key to this account’s local cache.
        // All network requests still require a live session and pass RLS.
        if (cached) setHome(cached)
        else setMessage('Для первого входа нужны подключение к сети и доступ к хранилищу браузера.')
      }
    }
    void verify()
    window.addEventListener('online', verify)
    window.addEventListener('focus', verify)
    return () => {
      alive = false
      window.removeEventListener('online', verify)
      window.removeEventListener('focus', verify)
    }
  }, [user.id, last, attempt])

  async function signOut() {
    const { error } = await getSupabaseClient().auth.signOut({ scope: 'local' })
    if (error) {
      setHome('')
      setMessage('Не удалось завершить сеанс. Проверьте сеть и повторите выход.')
    }
  }

  if (!home) return <Panel>
    <p role="status">{message || 'Проверяем доступ к меню…'}</p>
    {message && <button className={button} onClick={() => retry(v => v + 1)}>Повторить</button>}
    <button className="min-h-11" onClick={signOut}>Выйти</button>
  </Panel>
  const account = { household: home, storageKey: prefix + ':home:' + encodeURIComponent(home), email: user.email ?? '', signOut }
  return <RecoveryBoundary key={account.storageKey} account={account}>{children(account)}</RecoveryBoundary>
}

export default function Household({ children }: { children: (account: Account) => ReactNode }) {
  const [user, setUser] = useState<User | null>()
  useEffect(() => {
    const { data } = getSupabaseClient().auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
    })
    return () => data.subscription.unsubscribe()
  }, [])
  if (user === undefined) return <Panel><p role="status">Открываем меню…</p></Panel>
  if (!user) return <SignIn />
  return <Membership key={user.id} user={user}>{children}</Membership>
}
