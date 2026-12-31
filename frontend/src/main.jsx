import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './styles/base.css'
import './styles/frame.css'
import './styles/sheet.css'
import './styles/song.css'
import './styles/player.css'
import './styles/pages.css'
import './styles/collection.css'
import './styles/library.css'
import './styles/account.css'
import './styles/mini.css'
import App from './App.jsx'
import { applyTheme } from './store/themeStore'

applyTheme()

// Global image error fallback: replace broken images with an inline SVG placeholder.
// Runs in capture phase to catch <img> load errors across the app.
window.addEventListener(
  'error',
  (e) => {
    const el = e.target
    if (el && el.tagName === 'IMG') {
      // Small gray SVG placeholder data URI
      const placeholder =
        'data:image/svg+xml;utf8,' +
        encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 24 24" fill="none"><rect width="100%" height="100%" fill="#2a2a2a"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-size="10" fill="#9b9b9b">No image</text></svg>`,
        )

      try {
        if (el.src !== placeholder) el.src = placeholder
      } catch {
        // ignore
      }
    }
  },
  true,
)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
