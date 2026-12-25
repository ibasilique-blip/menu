import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const scope = import.meta.env.BASE_URL
  void navigator.serviceWorker.register(scope + 'sw.js', { scope }).catch(() => {
    // Private mode or a full cache can disable offline launch. Data sync and
    // the account-scoped journal are independent of the static asset cache.
    console.warn('Не удалось сохранить файлы приложения для запуска без сети.')
  })
}
