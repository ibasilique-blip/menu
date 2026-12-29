import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { menuEndpoint } from './menuEndpoint'

const endpoint = menuEndpoint(location, import.meta.env.PROD,
  import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)

export const supabaseConfigured = endpoint !== null
export const setupMessage = 'Для тестового запуска укажите в файле .env.local адрес отдельного проекта Supabase (VITE_SUPABASE_URL) и его публичный ключ (VITE_SUPABASE_PUBLISHABLE_KEY). Затем перезапустите сервер разработки или пересоберите приложение.'
// device.ts parses this URL at import time for its storage namespace. The
// placeholder never reaches createClient, even if called before mounting.
export const SUPABASE_URL = endpoint?.url ?? 'https://unconfigured.invalid'

let client: SupabaseClient | null = null

export function getSupabaseClient(): SupabaseClient {
  if (!endpoint) throw new Error(setupMessage)
  if (!client) {
    client = createClient(endpoint.url, endpoint.publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      realtime: {
        params: { eventsPerSecond: 5 },
      },
    })
  }
  return client
}
