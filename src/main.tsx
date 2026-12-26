import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { setupMessage, supabaseConfigured } from './lib/supabaseClient'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {supabaseConfigured ? <App /> : (
      <main className="mx-auto grid max-w-md gap-4 px-5 py-12">
        <h1 className="serif text-3xl">Подключение не настроено</h1>
        <p role="alert" className="break-words">{setupMessage}</p>
      </main>
    )}
  </StrictMode>,
)

if (supabaseConfigured && import.meta.env.PROD && 'serviceWorker' in navigator) {
  const scope = import.meta.env.BASE_URL
  void navigator.serviceWorker.register(scope + 'sw.js', { scope }).catch(() => {
    // Private mode or a full cache can disable offline launch. Data sync and
    // the account-scoped journal are independent of the static asset cache.
    console.warn('Не удалось сохранить файлы приложения для запуска без сети.')
  })
}
