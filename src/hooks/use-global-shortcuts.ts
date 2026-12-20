import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'

const SEARCH_SELECTOR = '[data-page]:not([hidden]) [data-search-input] input'

function focusVisibleSearch(): boolean {
  const input = document.querySelector<HTMLInputElement>(SEARCH_SELECTOR)
  if (!input) {
    return false
  }
  input.focus()
  input.select()
  return true
}

export function useGlobalShortcuts({ onToggleHelp }: { onToggleHelp: () => void }) {
  const navigate = useNavigate()

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('[data-app-context-menu]')) return
      if (!event.ctrlKey && !event.metaKey) {
        return
      }
      if (event.altKey) {
        return
      }
      switch (event.key) {
        case '1':
          event.preventDefault()
          navigate('/prompt-collection')
          break
        case '2':
          event.preventDefault()
          navigate('/workspaces')
          break
        case '3':
          event.preventDefault()
          navigate('/examples')
          break
        case '4':
          event.preventDefault()
          navigate('/models')
          break
        case 'f':
        case 'F':
          event.preventDefault()
          if (!focusVisibleSearch()) {
            navigate('/prompt-collection')
            window.setTimeout(focusVisibleSearch, 0)
          }
          break
        case '/':
          event.preventDefault()
          onToggleHelp()
          break
        default:
          break
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [navigate, onToggleHelp])
}
