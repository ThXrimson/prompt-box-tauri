import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { applyStoredTheme, MATERIAL_PRESETS, THEME_PRESETS, useThemeStore } from './theme'

beforeEach(() => {
  localStorage.clear()
  applyStoredTheme()
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  applyStoredTheme()
})

describe('appearance preferences', () => {
  it('keeps the legacy mode and supplies defaults for new preferences', () => {
    localStorage.setItem('theme-mode', 'light')
    applyStoredTheme()

    expect(useThemeStore.getState()).toMatchObject({ mode: 'light', theme: 'indigo', material: 'flat' })
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(document.documentElement.style.colorScheme).toBe('light')
  })

  it('recovers from missing or invalid saved preferences independently', () => {
    expect(useThemeStore.getState()).toMatchObject({ mode: 'dark', theme: 'indigo', material: 'flat' })
    localStorage.setItem('theme-mode', 'system')
    localStorage.setItem('theme-preset', 'unknown')
    localStorage.setItem('theme-material', 'frosted')
    applyStoredTheme()
    expect(useThemeStore.getState()).toMatchObject({ mode: 'dark', theme: 'indigo', material: 'frosted' })

    localStorage.setItem('theme-preset', 'ocean')
    localStorage.setItem('theme-material', 'unknown')
    applyStoredTheme()
    expect(useThemeStore.getState()).toMatchObject({ mode: 'dark', theme: 'ocean', material: 'flat' })
  })

  for (const theme of THEME_PRESETS) {
    for (const material of MATERIAL_PRESETS) {
      for (const mode of ['light', 'dark'] as const) {
        it(`restores ${theme.id}/${material.id}/${mode} before rendering`, () => {
          const state = useThemeStore.getState()
          state.setTheme(theme.id)
          state.setMaterial(material.id)
          state.apply(mode)

          // Replace in-memory/DOM preferences to prove startup reads persisted values.
          useThemeStore.setState({ mode: mode === 'light' ? 'dark' : 'light', theme: 'indigo', material: 'flat' })
          document.documentElement.removeAttribute('data-theme')
          document.documentElement.removeAttribute('data-material')
          applyStoredTheme()

          expect(useThemeStore.getState()).toMatchObject({ mode, theme: theme.id, material: material.id })
          expect(document.documentElement.dataset.theme).toBe(theme.id)
          expect(document.documentElement.dataset.material).toBe(material.id)
          expect(document.documentElement.classList.contains('dark')).toBe(mode === 'dark')
          expect(document.documentElement.style.colorScheme).toBe(mode)
        })
      }
    }
  }

  it('toggles mode without losing theme or material', () => {
    const state = useThemeStore.getState()
    state.setTheme('forest')
    state.setMaterial('soft')
    state.toggle()
    expect(useThemeStore.getState()).toMatchObject({ mode: 'light', theme: 'forest', material: 'soft' })
    state.toggle()
    expect(useThemeStore.getState()).toMatchObject({ mode: 'dark', theme: 'forest', material: 'soft' })
    applyStoredTheme()
    expect(useThemeStore.getState()).toMatchObject({ mode: 'dark', theme: 'forest', material: 'soft' })
  })

  it('resets both live and saved preferences', () => {
    const state = useThemeStore.getState()
    state.apply('light')
    state.setTheme('ocean')
    state.setMaterial('frosted')
    state.reset()
    expect(useThemeStore.getState()).toMatchObject({ mode: 'dark', theme: 'indigo', material: 'flat' })
    applyStoredTheme()
    expect(document.documentElement.dataset).toMatchObject({ theme: 'indigo', material: 'flat' })
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('applies and resets appearance when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('unavailable') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('unavailable') })
    applyStoredTheme()
    const state = useThemeStore.getState()
    state.setTheme('graphite')
    state.setMaterial('frosted')
    state.apply('light')
    expect(document.documentElement.dataset).toMatchObject({ theme: 'graphite', material: 'frosted' })
    expect(document.documentElement.style.colorScheme).toBe('light')
    state.reset()
    expect(document.documentElement.dataset).toMatchObject({ theme: 'indigo', material: 'flat' })
    expect(document.documentElement.style.colorScheme).toBe('dark')
  })
})
