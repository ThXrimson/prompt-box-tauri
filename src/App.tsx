import { Loader2, RotateCw, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { HashRouter, useLocation, useNavigate } from 'react-router-dom'

import { AppContextMenuProvider } from '@/components/app-context-menu'
import { TextContextMenuHost } from '@/components/text-context-menu'
import { AppShell } from '@/components/app-shell'
import { DialogHost } from '@/components/dialog-host'
import { ShortcutHelp } from '@/components/shortcut-help'
import { Button } from '@/components/ui/button'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { WelcomeDialog } from '@/components/welcome-dialog'
import { useGlobalShortcuts } from '@/hooks/use-global-shortcuts'
import { ExampleList } from '@/pages/example-list'
import { ModelList } from '@/pages/model-list'
import { PromptCollection } from '@/pages/prompt-collection'
import { Workspace } from '@/pages/workspace'
import { WorkspaceList } from '@/pages/workspace-list'
import { useDataStore } from '@/store/data'
import { useThemeStore } from '@/store/theme'

function Pages() {
  const location = useLocation()
  const navigate = useNavigate()
  const path = location.pathname
  const [lastWorkspaceId, setLastWorkspaceId] = useState('')

  const routeWorkspaceId = /^\/workspace\/([^/]+)$/.exec(path)?.[1]
  const workspaceId = routeWorkspaceId ?? lastWorkspaceId

  useEffect(() => {
    if (routeWorkspaceId) {
      setLastWorkspaceId(routeWorkspaceId)
    }
  }, [routeWorkspaceId])

  useEffect(() => {
    if (path === '/') {
      navigate('/prompt-collection', { replace: true })
    }
  }, [path, navigate])

  const isPromptCollection = path === '/prompt-collection' || path === '/'
  const isWorkspaceList = path === '/workspaces'
  const isExamples = path === '/examples'
  const isModels = path === '/models'
  const isWorkspace = routeWorkspaceId !== undefined

  return (
    <div className="h-full min-h-0">
      <div data-page hidden={!isPromptCollection} className="h-full min-h-0">
        <PromptCollection />
      </div>
      <div data-page hidden={!isWorkspaceList} className="h-full min-h-0">
        <WorkspaceList />
      </div>
      <div data-page hidden={!isExamples} className="h-full min-h-0">
        <ExampleList />
      </div>
      <div data-page hidden={!isModels} className="h-full min-h-0">
        <ModelList />
      </div>
      <div data-page hidden={!isWorkspace} className="h-full min-h-0">
        {workspaceId ? <Workspace workspaceId={workspaceId} /> : null}
      </div>
    </div>
  )
}

function AppRoot() {
  const loaded = useDataStore((state) => state.loaded)
  const error = useDataStore((state) => state.error)
  const initialize = useDataStore((state) => state.initialize)
  const dataDir = useDataStore((state) => state.dataDir)
  const mode = useThemeStore((state) => state.mode)
  const [helpOpen, setHelpOpen] = useState(false)
  const navigate = useNavigate()
  const previousDir = useRef(dataDir)

  useGlobalShortcuts({ onToggleHelp: () => setHelpOpen((value) => !value) })

  useEffect(() => {
    void initialize()
  }, [initialize])

  // A data-dir switch invalidates every page-level selection; go back to a page
  // that is meaningful for any library.
  useEffect(() => {
    if (previousDir.current === dataDir) {
      return
    }
    const wasLoaded = previousDir.current !== ''
    previousDir.current = dataDir
    if (wasLoaded) {
      navigate('/prompt-collection', { replace: true })
    }
  }, [dataDir, navigate])

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <TriangleAlert className="size-8 text-destructive" />
        <div className="text-sm font-medium">数据加载失败</div>
        <div className="max-w-md text-xs text-muted-foreground">{error}</div>
        <Button size="sm" variant="outline" onClick={() => void initialize()}>
          <RotateCw />
          重试
        </Button>
      </div>
    )
  }

  if (!loaded) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <>
      <AppShell>
        <Pages key={dataDir} />
      </AppShell>
      <DialogHost />
      <ShortcutHelp open={helpOpen} onOpenChange={setHelpOpen} />
      <WelcomeDialog />
      <Toaster position="bottom-right" theme={mode} closeButton />
    </>
  )
}

export default function App() {
  return (
    <HashRouter>
      <TooltipProvider delay={300}>
        <AppContextMenuProvider>
          <TextContextMenuHost />
          <AppRoot />
        </AppContextMenuProvider>
      </TooltipProvider>
    </HashRouter>
  )
}
