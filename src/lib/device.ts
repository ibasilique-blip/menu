import { getSupabaseClient, SUPABASE_URL } from './supabaseClient'
import { STORAGE_KEY } from './storage'
import { randomSecret, type Slot } from './accessKeys'

export type Device = { id: string; slot: Slot; name: string; created: string }
export type Session = Omit<Device, 'created'> & { household: string; recovery: boolean; topic: string }
export type Binding = { token: string; session?: Session }

export const deviceKey = `${STORAGE_KEY}:device:${new URL(SUPABASE_URL).host}`
export const changed = 'menu-device-changed'

export function queueKey(session: Session) {
  return `${deviceKey}:home:${encodeURIComponent(session.household)}:profile:${session.slot}`
}

export function readBinding(): Binding | null {
  const raw = localStorage.getItem(deviceKey)
  if (!raw) return null
  try {
    const value = JSON.parse(raw)
    if (typeof value?.token !== 'string' || !/^[0-9a-f]{64}$/.test(value.token)) return null
    return { token: value.token, session: value.session ? sessionOf(value.session) : undefined }
  } catch { return null }
}

export function clearBinding(token: string) {
  if (readBinding()?.token !== token) return
  localStorage.removeItem(deviceKey)
  window.dispatchEvent(new Event(changed))
}

export class Denied extends Error {}
export class NetworkError extends Error {}

type Action = 'session' | 'connect' | 'invite' | 'cancel' | 'devices' | 'backup' | 'revoke' | 'logout' | 'read' | 'check' | 'save'

export async function request(token: string, action: Action, data: object = {}): Promise<unknown> {
  if (readBinding()?.token !== token) throw new Denied('Устройство отключено.')
  const offline = 'Нет ответа от сервера. Проверьте сеть и повторите.'
  if (!navigator.onLine) throw new NetworkError(offline)
  try {
    const { data: value, error, status } = await getSupabaseClient()
      .rpc('menu_device', { p_device: token, p_action: action, p_data: data })
      .abortSignal(AbortSignal.timeout(12_000))
    if (error?.code === '42501') {
      if (action !== 'connect' && (action !== 'session' || readBinding()?.session)) clearBinding(token)
      throw new Denied(action === 'connect'
        ? 'Код недействителен, истёк или уже использован. Получите новый QR-код или введите резервный ключ.'
        : 'Доступ с этого устройства закрыт.')
    }
    if (action === 'logout' && error?.code === '22023') {
      throw new Error('Перед выходом с последнего устройства создайте резервный ключ.')
    }
    if (status === 0 || status >= 500) throw new NetworkError(offline)
    if (error || value == null) throw new Error('Не удалось выполнить действие. Обновите страницу и повторите.')
    if (readBinding()?.token !== token) throw new Denied('Профиль изменился в другой вкладке.')
    return value
  } catch (e) {
    if (e instanceof TypeError || (e instanceof DOMException && /Abort|Timeout/.test(e.name))) throw new NetworkError(offline)
    throw e
  }
}

export function sessionOf(value: unknown): Session {
  const s = value as Session
  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
  if (!s || !uuid.test(s.id) || !uuid.test(s.topic) || (s.slot !== 1 && s.slot !== 2) ||
      !s.household || typeof s.household !== 'string' || typeof s.name !== 'string' ||
      typeof s.recovery !== 'boolean') throw new Error('Не удалось подтвердить профиль.')
  return { id: s.id, slot: s.slot, name: s.name, topic: s.topic, household: s.household, recovery: s.recovery }
}

export function remember(token: string, result: unknown) {
  const session = sessionOf(result)
  if (readBinding()?.token !== token) throw new Denied('Вы уже вошли в другой вкладке.')
  const binding = { token, session }
  const raw = JSON.stringify(binding)
  if (localStorage.getItem(deviceKey) !== raw) localStorage.setItem(deviceKey, raw)
  return binding
}

export async function connect(code: string, name: string) {
  const old = readBinding()
  if (old?.session) throw new Error('На этом устройстве уже есть профиль.')
  // Persist before POST. If a response disappears after the one-time code was
  // consumed, session() can still recover the very same device on restart.
  const token = old?.token ?? randomSecret(32)
  if (!old) localStorage.setItem(deviceKey, JSON.stringify({ token }))
  const data = await request(token, 'connect', { code, name })
  return remember(token, data)
}
