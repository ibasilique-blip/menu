export type Slot = 1 | 2
export const profile = (slot: Slot) => slot === 1 ? 'Дмитрий' : 'Девушка'

function hex(bytes: Uint8Array) {
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('')
}

export function randomSecret(bytes: 24 | 32) {
  return hex(crypto.getRandomValues(new Uint8Array(bytes)))
}

export async function fingerprint(code: string) {
  if (!/^[a-f0-9]{48}$/.test(code)) throw new Error('Неверная длина кода')
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))))
}

export function formatted(code: string) {
  return code.toUpperCase().match(/.{1,6}/g)?.join('-') ?? ''
}

export function parseCode(text: string) {
  const code = text.trim().toLowerCase().replace(/[-\s]/g, '')
  return /^[a-f0-9]{48}$/.test(code) ? code : null
}

export function inviteURL(page: string, code: string) {
  const url = new URL(page)
  url.search = ''
  url.hash = 'join=' + code
  return url.href
}

// No invitation material in a query string, referrer, telemetry or browser
// history after initialization. Redemption requires an explicit user action.
export function consumeFragment(location: Pick<Location, 'hash' | 'pathname'>, history: Pick<History, 'replaceState'>) {
  if (!location.hash.startsWith('#join=')) return null
  const code = parseCode(location.hash.slice(6))
  history.replaceState(null, '', location.pathname)
  return code
}
