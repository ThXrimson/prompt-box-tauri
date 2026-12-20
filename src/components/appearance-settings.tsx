import { RotateCcw } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { MATERIAL_PRESETS, THEME_PRESETS, useThemeStore } from '@/store/theme'

export function AppearanceSettings() {
  const mode = useThemeStore((state) => state.mode)
  const theme = useThemeStore((state) => state.theme)
  const material = useThemeStore((state) => state.material)
  const apply = useThemeStore((state) => state.apply)
  const setTheme = useThemeStore((state) => state.setTheme)
  const setMaterial = useThemeStore((state) => state.setMaterial)
  const reset = useThemeStore((state) => state.reset)

  return (
    <section className="space-y-3" aria-label="外观设置">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium">外观</h3>
        <Button size="xs" variant="ghost" onClick={reset}>
          <RotateCcw />
          恢复默认外观
        </Button>
      </div>
      <fieldset className="space-y-1.5">
        <legend className="mb-1 text-[11px] text-muted-foreground">明暗模式</legend>
        <div className="flex gap-4">
          {(['light', 'dark'] as const).map((value) => (
            <label key={value} className="flex cursor-pointer items-center gap-1.5 text-xs">
              <input
                type="radio"
                name="appearance-mode"
                value={value}
                checked={mode === value}
                onChange={() => apply(value)}
                className="accent-primary"
              />
              {value === 'light' ? '浅色' : '深色'}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-[11px] text-muted-foreground">主题（Theme）· 配色</legend>
        <div className="grid grid-cols-2 gap-1.5">
          {THEME_PRESETS.map((preset) => (
            <label
              key={preset.id}
              className="flex cursor-pointer items-start gap-2 rounded-md border border-border p-2 transition-colors hover:bg-accent has-checked:border-primary has-checked:bg-accent"
            >
              <input
                type="radio"
                name="appearance-theme"
                value={preset.id}
                checked={theme === preset.id}
                onChange={() => setTheme(preset.id)}
                className="mt-0.5 accent-primary"
              />
              <span>
                <span className="block text-xs font-medium">{preset.name}</span>
                <span className="block text-[11px] text-muted-foreground">{preset.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-[11px] text-muted-foreground">材质（Material）· 表面与圆角</legend>
        <div className="space-y-1.5">
          {MATERIAL_PRESETS.map((preset) => (
            <label
              key={preset.id}
              className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-2 py-1.5 transition-colors hover:bg-accent has-checked:border-primary has-checked:bg-accent"
            >
              <input
                type="radio"
                name="appearance-material"
                value={preset.id}
                checked={material === preset.id}
                onChange={() => setMaterial(preset.id)}
                className="accent-primary"
              />
              <span className="text-xs font-medium">{preset.name}</span>
              <span className="text-[11px] text-muted-foreground">{preset.description}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="text-[11px] text-muted-foreground">选择立即生效并自动保存。毛玻璃仅作用于应用内面板与弹层，不改变窗口透明度。</p>
    </section>
  )
}
