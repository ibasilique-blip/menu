import { useEffect, useState } from 'react'
import type { Account } from './Household'
import InviteQR from './InviteQR'
import { fingerprint, formatted, inviteURL, profile, randomSecret, type Slot } from './lib/accessKeys'
import { request, type Device } from './lib/device'

const button = 'min-h-12 w-full rounded-full border border-[var(--line)] px-4 disabled:opacity-50'
const primary = button + ' bg-[var(--green)] text-white'
const muted = 'text-sm text-[var(--ink-soft)]'

type Page = { kind: 'home' | 'logout' } | { kind: 'backup'; code: string } |
  { kind: 'invite'; slot: Slot; code: string; until: number } | { kind: 'revoke'; target: Device }

function Copy({ value, label }: { value: string; label: string }) {
  const [message, setMessage] = useState('')
  return <>
    <button className={button} type="button" onClick={async () => {
      try { await navigator.clipboard.writeText(value); setMessage('Скопировано') }
      catch { setMessage('Выделите и скопируйте код вручную.') }
    }}>{label}</button>
    {message && <p className={muted} role="status">{message}</p>}
  </>
}

function Ticket({ ticket }: { ticket: Extract<Page, { kind: 'invite' }> }) {
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const left = Math.max(0, Math.ceil((ticket.until - now) / 1000))
  const url = inviteURL(location.href, ticket.code)
  return left > 0 ? <>
    <h3 className="text-xl font-semibold">Профиль «{profile(ticket.slot)}»</h3>
    <InviteQR value={url} />
    <p>Откройте камеру другого телефона и наведите на QR-код. Один вход в течение {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}.</p>
    <p className={muted}>Для входа в другой браузер скопируйте код. Передавайте его только друг другу.</p>
    <details><summary className="min-h-11 cursor-pointer">Показать код</summary>
      <code className="block select-all break-all">{formatted(ticket.code)}</code>
    </details>
    <Copy value={formatted(ticket.code)} label="Скопировать код" />
  </> : <p role="status">Приглашение истекло. Можно создать новое.</p>
}

export default function Devices({ account, pending, onBack }: {
  account: Account; pending: boolean; onBack: () => void
}) {
  const [page, go] = useState<Page>({ kind: 'home' })
  const [devices, setDevices] = useState<Device[]>([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, confirm] = useState(false)
  const partner: Slot = account.slot === 1 ? 2 : 1
  const token = account.token

  useEffect(() => {
    let live = true
    async function load() {
      try {
        const result = await request(token, 'devices') as { devices: Device[] }
        if (live && Array.isArray(result.devices)) setDevices(result.devices)
      } catch { if (live) setError('Не удалось получить список устройств. Проверьте сеть.') }
    }
    if (page.kind === 'home') void load()
    return () => { live = false }
  }, [token, page])

  async function perform(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setMessage('')
    setError('')
    try { await action() }
    catch (e) { setError(e instanceof Error ? e.message : 'Проверьте подключение.') }
    finally { setBusy(false) }
  }

  function invite(slot: Slot) {
    void perform(async () => {
      const code = randomSecret(24)
      const until = Date.now() + 300_000
      await request(token, 'invite', { slot, hash: await fingerprint(code) })
      go({ kind: 'invite', slot, code, until })
    })
  }

  const back = () => {
    setError('')
    setMessage('')
    confirm(false)
    go({ kind: 'home' })
  }
  return <div className="grid gap-3">
    {page.kind === 'home' && <>
      <p>Вы вошли как <strong>{profile(account.slot)}</strong></p>
      <button disabled={busy} className={primary} onClick={() => invite(partner)}>QR для профиля «{profile(partner)}»</button>
      <button disabled={busy} className={button} onClick={() => invite(account.slot)}>Подключить моё устройство</button>
      <p className={muted}>Приглашение действует пять минут. Оно заменит предыдущий QR с этого устройства.</p>
      <h3 className="mt-1 font-semibold">Восстановление доступа</h3>
      <p className={muted}>{account.recovery ? 'Личный ключ активен. После использования понадобится новый.' : 'Создайте личный ключ на случай, если потеряете доступ к обоим телефонам.'}</p>
      <button disabled={busy} className={button} onClick={() => {
        setMessage(''); setError(''); go({ kind: 'backup', code: randomSecret(24) })
      }}>{account.recovery ? 'Заменить резервный ключ' : 'Создать резервный ключ'}</button>
      <h3 className="mt-1 font-semibold">Устройства дома</h3>
      <ul>{devices.map(d => <li key={d.id} className="flex items-center justify-between gap-3 border-b border-[var(--line)] py-2">
        <span className="min-w-0 break-words">{d.name} · {profile(d.slot)}
          <span className={'block ' + muted}>{d.id === account.id ? 'Это устройство' :
            new Date(d.created).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}</span>
        </span>
        {d.id !== account.id && <button className="min-h-11 text-[var(--terracotta)]" onClick={() => go({ kind: 'revoke', target: d })}>Отключить</button>}
      </li>)}</ul>
      <button className={button} onClick={() => go({ kind: 'logout' })}>Выйти на этом устройстве</button>
      <button className="min-h-11 text-[var(--green)]" onClick={onBack}>К настройкам</button>
    </>}
    {page.kind === 'invite' && <>
      <Ticket ticket={page} />
      <button className={button} disabled={busy} onClick={() => void perform(async () => {
        await request(token, 'cancel')
        back()
      })}>Завершить приглашение</button>
    </>}
    {page.kind === 'backup' && <>
      <h3 className="text-xl font-semibold">Ключ профиля «{profile(account.slot)}»</h3>
      <p>Сохраните ключ в менеджере паролей. Он даёт один вход в ваш профиль и больше не отобразится.</p>
      <code className="select-all break-all rounded-xl bg-[var(--stone)] p-3 text-lg">{formatted(page.code)}</code>
      <Copy value={formatted(page.code)} label="Скопировать ключ" />
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={saved} onChange={e => confirm(e.target.checked)} />Я сохранил ключ</label>
      <p className={muted}>После активации прежний ключ перестанет действовать.</p>
      <button className={primary} disabled={busy || !saved} onClick={() => void perform(async () => {
        await request(token, 'backup', { hash: await fingerprint(page.code) })
        await account.check()
        back()
        setMessage('Ключ активирован.')
      })}>Активировать ключ</button>
      <button className={button} disabled={busy} onClick={back}>Отмена</button>
    </>}
    {page.kind === 'revoke' && <>
      <p>Отключить «{page.target.name}» ({profile(page.target.slot)})? Доступ к серверу, приглашения и резервный ключ, созданные на нём, будут отозваны. Сохранённые на нём данные нельзя стереть удалённо.</p>
      <button className={primary} disabled={busy} onClick={() => void perform(async () => {
        await request(token, 'revoke', { id: page.target.id })
        await account.check()
        back()
        setMessage('Устройство отключено.')
      })}>Подтвердить отключение</button>
      <button className={button} disabled={busy} onClick={back}>Отмена</button>
    </>}
    {page.kind === 'logout' && <>
      <p>Для повторного входа нужен резервный ключ или QR с другого устройства. Локальная копия останется в браузере.</p>
      {pending && <p role="alert">Дождитесь отправки изменений перед выходом.</p>}
      {!account.recovery && devices.length < 2 && <p role="alert">Сначала активируйте резервный ключ, чтобы сохранить доступ.</p>}
      <button className={primary} disabled={busy || pending || (!account.recovery && devices.length < 2)} onClick={() => void perform(account.signOut)}>Выйти</button>
      <button className={button} disabled={busy} onClick={back}>Отмена</button>
    </>}
    {error && <p role="alert" className="text-[var(--terracotta)]">{error}</p>}
    {message && <p role="status">{message}</p>}
  </div>
}
