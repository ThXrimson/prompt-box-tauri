import { create } from 'zustand'

export type ThemeMode = 'light' | 'dark'

export const THEME_PRESETS = [
  { id: 'graphite', name: '石墨', description: '中性灰，减少色彩干扰' },
  { id: 'indigo', name: '靛蓝', description: '经典紫蓝，清晰突出选中项' },
  { id: 'ocean', name: '海蓝', description: '清爽蓝色，适合长时间编辑' },
  { id: 'forest', name: '青绿', description: '柔和青绿，低调而鲜明' },
] as const

export const MATERIAL_PRESETS = [
  { id: 'flat', name: '平面', description: '实色表面、紧凑圆角，无模糊' },
  { id: 'soft', name: '柔和', description: '柔和底色、圆润边缘，轻量弹层阴影' },
  { id: 'frosted', name: '毛玻璃', description: '半透明面板与弹层，局部背景模糊' },
] as const

export type ThemePreset = (typeof THEME_PRESETS)[number]['id']
export type MaterialPreset = (typeof MATERIAL_PRESETS)[number]['id']

const MODE_KEY = 'theme-mode'
const THEME_KEY = 'theme-preset'
const MATERIAL_KEY = 'theme-material'
const DEFAULT_THEME: ThemePreset = 'indigo'
const DEFAULT_MATERIAL: MaterialPreset = 'flat'

function readPreference(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function persistPreference(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Appearance still works when storage is unavailable.
  }
}

export function readStoredTheme(): ThemeMode {
  return readPreference(MODE_KEY) === 'light' ? 'light' : 'dark'
}

function readAppearance() {
  const theme = readPreference(THEME_KEY)
  const material = readPreference(MATERIAL_KEY)
  return {
    mode: readStoredTheme(),
    theme: THEME_PRESETS.find((preset) => preset.id === theme)?.id ?? DEFAULT_THEME,
    material: MATERIAL_PRESETS.find((preset) => preset.id === material)?.id ?? DEFAULT_MATERIAL,
  }
}

function applyAppearance({ mode, theme, material }: Pick<ThemeState, 'mode' | 'theme' | 'material'>): void {
  const root = document.documentElement
  root.classList.toggle('dark', mode === 'dark')
  root.style.colorScheme = mode
  root.dataset.theme = theme
  root.dataset.material = material
}

interface ThemeState {
  mode: ThemeMode
  theme: ThemePreset
  material: MaterialPreset
  apply: (mode: ThemeMode) => void
  setTheme: (theme: ThemePreset) => void
  setMaterial: (material: MaterialPreset) => void
  toggle: () => void
  reset: () => void
}

export const useThemeStore = create<ThemeState>((set, get) => {
  const update = (patch: Partial<Pick<ThemeState, 'mode' | 'theme' | 'material'>>) => {
    const state = get()
    applyAppearance({
      mode: patch.mode ?? state.mode,
      theme: patch.theme ?? state.theme,
      material: patch.material ?? state.material,
    })
    set(patch)
  }
  return {
    ...readAppearance(),
    apply: (mode) => {
      persistPreference(MODE_KEY, mode)
      update({ mode })
    },
    setTheme: (theme) => {
      persistPreference(THEME_KEY, theme)
      update({ theme })
    },
    setMaterial: (material) => {
      persistPreference(MATERIAL_KEY, material)
      update({ material })
    },
    toggle: () => get().apply(get().mode === 'light' ? 'dark' : 'light'),
    reset: () => {
      persistPreference(MODE_KEY, 'dark')
      persistPreference(THEME_KEY, DEFAULT_THEME)
      persistPreference(MATERIAL_KEY, DEFAULT_MATERIAL)
      update({ mode: 'dark', theme: DEFAULT_THEME, material: DEFAULT_MATERIAL })
    },
  }
})

/** Applies all persisted appearance preferences before the first render. */
export function applyStoredTheme(): ThemeMode {
  const appearance = readAppearance()
  applyAppearance(appearance)
  useThemeStore.setState(appearance)
  return appearance.mode
}
