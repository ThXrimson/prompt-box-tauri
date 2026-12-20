import { Boxes, Fingerprint, Images, Languages, LayoutGrid, Moon, ScanText, Settings, Sparkles, Sun } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { HashTool } from '@/components/hash-tool'
import { ImageMetadataTool } from '@/components/image-metadata-tool'
import { SettingsDialog } from '@/components/settings-dialog'
import { TitleBar } from '@/components/title-bar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { useThemeStore } from '@/store/theme'

interface NavItem {
  path: string
  match: (pathname: string) => boolean
  label: string
  icon: LucideIcon
}

const NAV_ITEMS: NavItem[] = [
  {
    path: '/prompt-collection',
    match: (pathname) => pathname === '/prompt-collection' || pathname === '/',
    label: '提示词库 (Ctrl+1)',
    icon: Languages,
  },
  {
    path: '/workspaces',
    match: (pathname) => pathname.startsWith('/workspace'),
    label: '工作区 (Ctrl+2)',
    icon: LayoutGrid,
  },
  {
    path: '/examples',
    match: (pathname) => pathname === '/examples',
    label: '示例 (Ctrl+3)',
    icon: Images,
  },
  {
    path: '/models',
    match: (pathname) => pathname === '/models',
    label: '模型 (Ctrl+4)',
    icon: Boxes,
  },
]

function RailButton({
  active,
  label,
  icon: Icon,
  onClick,
}: {
  active?: boolean
  label: string
  icon: LucideIcon
  onClick: () => void
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            aria-current={active ? 'page' : undefined}
            onClick={onClick}
            className={cn(
              'relative flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
              active && 'bg-accent text-foreground',
            )}
          />
        }
      >
        {active ? (
          <span className="absolute top-1/2 left-0 h-4 w-0.5 -translate-y-1/2 rounded-r bg-primary" />
        ) : null}
        <Icon className="size-4" />
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const location = useLocation()
  const mode = useThemeStore((state) => state.mode)
  const toggleTheme = useThemeStore((state) => state.toggle)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [hashOpen, setHashOpen] = useState(false)
  const [metadataOpen, setMetadataOpen] = useState(false)

  return (
    <div className="material-panel flex h-full w-full overflow-hidden">
      <aside className="flex w-12 shrink-0 flex-col">
        <div
          data-tauri-drag-region="deep"
          className="flex h-9 shrink-0 items-center justify-center select-none"
        >
          <div className="flex size-5 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Sparkles className="size-3" />
          </div>
        </div>
        <nav aria-label="主导航" className="flex min-h-0 flex-1 flex-col items-center gap-1 py-2">
          {NAV_ITEMS.map((item) => (
            <RailButton
              key={item.path}
              active={item.match(location.pathname)}
              label={item.label}
              icon={item.icon}
              onClick={() => navigate(item.path)}
            />
          ))}
          <div className="mt-auto flex flex-col items-center gap-1">
            <RailButton
              label="文件哈希"
              icon={Fingerprint}
              onClick={() => setHashOpen(true)}
            />
            <RailButton
              label="图片元数据"
              icon={ScanText}
              onClick={() => setMetadataOpen(true)}
            />
            <RailButton label="设置" icon={Settings} onClick={() => setSettingsOpen(true)} />
            <RailButton
              label={mode === 'dark' ? '切换到浅色' : '切换到深色'}
              icon={mode === 'dark' ? Sun : Moon}
              onClick={toggleTheme}
            />
          </div>
        </nav>
      </aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <TitleBar />
        <main className="min-h-0 min-w-0 flex-1 overflow-hidden rounded-tl-lg border-t border-l border-border bg-background p-2">
          {children}
        </main>
      </div>
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      <HashTool open={hashOpen} onOpenChange={setHashOpen} />
      <ImageMetadataTool open={metadataOpen} onOpenChange={setMetadataOpen} />
    </div>
  )
}
