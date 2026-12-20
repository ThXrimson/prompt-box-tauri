import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import App from './App'
import './index.css'
import { applyStoredTheme } from './store/theme'

// Prevent the WebView menu without blocking application right-click handlers.
document.addEventListener('contextmenu', (event) => event.preventDefault(), { capture: true })

applyStoredTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
