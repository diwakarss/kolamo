import React from 'react'
import ReactDOM from 'react-dom/client'
import { App } from './App'
import { initTheme } from './lib/theme'
import './ui'
import './legacy.css'
import './app.css'

initTheme()

async function boot(): Promise<void> {
  // Browser preview (npm run dev:web): install the in-memory mock bridges before the app reads window.study.
  if (import.meta.env.VITE_WEB_PREVIEW && !(window as unknown as { study?: unknown }).study) {
    const { installMock } = await import('./mock')
    installMock()
  }
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  )
}
void boot()
