const liveProject = new URL('https://kuwdagjlwuxluxkhdvbk.supabase.co')
const liveKey = 'sb_publishable_KukR9a4rNovff0vlEbmF5w_NWgIQay7'

// A local preview also serves a production build. Check the page that actually
// loaded it before using any part of the published project's configuration.
export function menuEndpoint(
  page: Pick<Location, 'origin' | 'pathname'>,
  productionBuild: boolean,
  configuredUrl?: string,
  configuredKey?: string,
) {
  const deployed = productionBuild && page.origin === 'https://ibasilique-blip.github.io'
    && (page.pathname === '/menu/' || page.pathname === '/menu/index.html')
  if (configuredUrl === undefined && configuredKey === undefined) {
    return deployed ? { url: liveProject.origin, publishableKey: liveKey } : null
  }

  const publishableKey = configuredKey?.trim()
  if (!configuredUrl || !publishableKey || !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(publishableKey)) return null
  let url: URL
  try { url = new URL(configuredUrl.trim()) } catch { return null }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) return null
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null

  const liveHost = url.hostname.replace(/\.+$/, '') === liveProject.hostname
  if ((liveHost || publishableKey === liveKey) && (!deployed || url.origin !== liveProject.origin)) return null
  return { url: url.origin, publishableKey }
}
