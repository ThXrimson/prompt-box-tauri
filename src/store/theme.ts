import { create } from 'zustand'

export type ThemeMode = 'light' | 'dark'

const STORAGE_KEY = 'theme-mode'

export function readStoredTheme(): ThemeMode {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'light' || stored === 'dark') {
      return stored
    }
  } catch {
    // ignore unavailable storage
  }
  return 'dark'
}

function applyClass(mode: ThemeMode): void {
  document.documentElement.classList.toggle('dark', mode === 'dark')
}

interface ThemeState {
  mode: ThemeMode
  apply: (mode: ThemeMode) => void
  toggle: () => void
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  mode: readStoredTheme(),
  apply: (mode) => {
    try {
      localStorage.setItem(STORAGE_KEY, mode)
    } catch {
      // ignore unavailable storage
    }
    applyClass(mode)
    set({ mode })
  },
  toggle: () => get().apply(get().mode === 'light' ? 'dark' : 'light'),
}))

/** Applies the persisted theme to <html> before the first render. */
export function applyStoredTheme(): ThemeMode {
  const mode = readStoredTheme()
  applyClass(mode)
  return mode
}
