import { getCurrentWindow } from '@tauri-apps/api/window'
import { Copy, Minus, Square, Sparkles, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'

import { cn } from '@/lib/utils'

const appWindow = getCurrentWindow()

function WindowButton({
  label,
  icon: Icon,
  danger,
  onClick,
}: {
  label: string
  icon: LucideIcon
  danger?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        'flex h-9 w-11 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
        danger && 'hover:bg-destructive hover:text-destructive-foreground',
      )}
    >
      <Icon className="size-3.5" />
    </button>
  )
}

export function TitleBar() {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    let unlisten: (() => void) | undefined
    let cancelled = false
    void appWindow.isMaximized().then((value) => {
      if (!cancelled) {
        setMaximized(value)
      }
    })
    void appWindow
      .onResized(() => {
        void appWindow.isMaximized().then((value) => {
          if (!cancelled) {
            setMaximized(value)
          }
        })
      })
      .then((fn) => {
        if (cancelled) {
          fn()
        } else {
          unlisten = fn
        }
      })
    return () => {
      cancelled = true
      unlisten?.()
    }
  }, [])

  const toggleMaximize = () => {
    void appWindow.toggleMaximize()
  }

  return (
    <div className="material-panel flex h-9 shrink-0 items-stretch justify-between border-b border-border select-none">
      <div
        data-tauri-drag-region="deep"
        className="flex min-w-0 flex-1 items-center gap-2 pl-2.5"
      >
        <div className="flex size-5 items-center justify-center rounded-[5px] bg-primary text-primary-foreground">
          <Sparkles className="size-3" />
        </div>
        <span className="truncate text-xs font-medium tracking-tight">Prompt Box</span>
      </div>
      <div className="flex items-stretch">
        <WindowButton label="最小化" icon={Minus} onClick={() => void appWindow.minimize()} />
        <WindowButton
          label={maximized ? '还原' : '最大化'}
          icon={maximized ? Copy : Square}
          onClick={toggleMaximize}
        />
        <WindowButton label="关闭" icon={X} danger onClick={() => void appWindow.close()} />
      </div>
    </div>
  )
}
