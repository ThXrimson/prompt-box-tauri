import {
  ChevronDown,
  ChevronUp,
  CircleCheck,
  Copy,
  CopyCheck,
  CornerDownLeft,
  Expand,
  HelpCircle,
  Info,
  Pencil,
  Redo2,
  Shrink,
  Undo2,
  CopyPlus,
} from 'lucide-react'
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { DraggableTags } from '@/components/draggable-tags'
import type { DraggableTagsHandle } from '@/components/draggable-tags'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { copyText } from '@/lib/clipboard'
import {
  editorToString,
  isLoraString,
  newEolPromptTag,
  stringToEditor,
  stringToLoraPromptTag,
  stringToSpecialPromptTag,
} from '@/lib/prompt-tag'
import type { PromptTag } from '@/lib/prompt-tag'
import type { Prompt } from '@/lib/models'
import { cn } from '@/lib/utils'
import { useDataStore } from '@/store/data'

const MIN_HEIGHT = 56
const MAX_HEIGHT = 800
const DEFAULT_HEIGHT = 220
const SEARCH_HISTORY_KEY = 'prompt-box:search-history'
const SEARCH_HISTORY_LIMIT = 10

export interface WorkspaceEditorHandle {
  addPromptTag: (prompt: Prompt) => void
  undo: () => void
  redo: () => void
  collapseAll: () => void
  uncollapseAll: () => void
  canUndo: boolean
  canRedo: boolean
}

function loadSearchHistory(): string[] {
  try {
    const raw = localStorage.getItem(SEARCH_HISTORY_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as unknown
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is string => typeof item === 'string')
      }
    }
  } catch {
    // storage may be unavailable
  }
  return []
}

function saveSearchHistory(history: string[]): void {
  try {
    localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(history))
  } catch {
    // storage may be unavailable
  }
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button variant="ghost" size="icon-xs" aria-label={label} disabled={disabled} onClick={onClick} />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

export const WorkspaceEditor = forwardRef<
  WorkspaceEditorHandle,
  { workspaceId: string; onSelectPrompt: (promptId: string) => void }
>(function WorkspaceEditor({ workspaceId, onSelectPrompt }, ref) {
  const navigate = useNavigate()
  const workspace = useDataStore((state) =>
    state.workspaces.find((item) => item.id === workspaceId),
  )
  const prompts = useDataStore((state) => state.prompts)

  const [isPositive, setIsPositive] = useState(true)
  const [editMode, setEditMode] = useState(false)
  const [editorInput, setEditorInput] = useState('')
  const [removeLora, setRemoveLora] = useState(false)
  const [height, setHeight] = useState(DEFAULT_HEIGHT)
  const [searchText, setSearchText] = useState('')
  const [searchHistory, setSearchHistory] = useState<string[]>(loadSearchHistory)
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [activeSuggestion, setActiveSuggestion] = useState(-1)
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false })

  const tagsRef = useRef<DraggableTagsHandle | null>(null)
  const beforeEditRef = useRef('')
  const lastHeightRef = useRef(DEFAULT_HEIGHT)
  const blurTimerRef = useRef<number | null>(null)
  const dragStateRef = useRef<{ startY: number; startHeight: number } | null>(null)

  const value = useMemo<PromptTag[]>(() => {
    if (!workspace) {
      return []
    }
    return structuredClone(
      (isPositive ? workspace.positive : workspace.negative) as PromptTag[],
    )
  }, [workspace, isPositive])

  const specialTexts = useMemo(
    () => prompts.filter((item) => item.kind === 'special').map((item) => item.text),
    [prompts],
  )

  const updateEditor = useCallback(
    (next: PromptTag[]) => {
      if (!workspace) {
        return
      }
      void useDataStore.getState().workspace.update(
        isPositive ? { id: workspace.id, positive: next } : { id: workspace.id, negative: next },
      )
    },
    [workspace, isPositive],
  )

  useEffect(() => {
    if (!workspace) {
      toast.error('工作区不存在或已被删除')
      navigate('/workspaces')
    }
  }, [workspace, navigate])

  useEffect(() => {
    return () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current)
      }
    }
  }, [])

  const switchEditMode = () => {
    if (editMode) {
      if (beforeEditRef.current !== editorInput) {
        updateEditor(stringToEditor(editorInput, specialTexts))
      }
    } else {
      const text = editorToString(value, false)
      setEditorInput(text)
      beforeEditRef.current = text
    }
    setEditMode((current) => !current)
  }

  const addPromptTag = (prompt: Prompt) => {
    tagsRef.current?.commit()
    const next = structuredClone(value)
    if (prompt.kind === 'lora') {
      const tag = stringToLoraPromptTag(`<lora:${prompt.text}>`)
      if (tag) {
        next.push(tag)
      }
    } else if (prompt.kind === 'special') {
      next.push(stringToSpecialPromptTag(prompt.text))
    } else {
      const tag = stringToEditor(prompt.text)[0]
      if (tag) {
        if (tag.kind === 'mono') {
          tag.translation = prompt.translation
        }
        next.push(tag)
      }
    }
    updateEditor(next)
  }

  useImperativeHandle(
    ref,
    () => ({
      addPromptTag,
      undo: () => tagsRef.current?.undo(),
      redo: () => tagsRef.current?.redo(),
      collapseAll: () => tagsRef.current?.collapseAll(),
      uncollapseAll: () => tagsRef.current?.uncollapseAll(),
      canUndo: historyState.canUndo,
      canRedo: historyState.canRedo,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [value, historyState],
  )

  const addHistory = (text: string) => {
    const trimmed = text.trim()
    if (trimmed.length === 0) {
      return
    }
    const next = [trimmed, ...searchHistory.filter((item) => item !== trimmed)].slice(
      0,
      SEARCH_HISTORY_LIMIT,
    )
    setSearchHistory(next)
    saveSearchHistory(next)
  }

  const confirmSearch = (text: string) => {
    const trimmed = text.trim()
    if (trimmed.length === 0) {
      return
    }
    addHistory(trimmed)
    tagsRef.current?.commit()
    const next = structuredClone(value)
    if (isLoraString(trimmed)) {
      const tag = stringToLoraPromptTag(trimmed)
      if (tag) {
        next.push(tag)
      }
    } else if (specialTexts.includes(trimmed)) {
      next.push(stringToSpecialPromptTag(trimmed))
    } else {
      next.push(...stringToEditor(trimmed))
    }
    updateEditor(next)
    setSearchText('')
  }

  const suggestions = useMemo(() => {
    const query = searchText.trim().toLowerCase()
    if (query.length === 0) {
      return []
    }
    const seen = new Set<string>()
    const historyMatches: string[] = []
    const promptMatches: string[] = []
    for (const item of searchHistory) {
      if (item.toLowerCase().includes(query) && !seen.has(item)) {
        seen.add(item)
        historyMatches.push(item)
      }
    }
    for (const item of prompts) {
      if (item.text.toLowerCase().includes(query) && !seen.has(item.text)) {
        seen.add(item.text)
        promptMatches.push(item.text)
      }
    }
    return [...historyMatches, ...promptMatches].slice(0, 20)
  }, [searchText, searchHistory, prompts])

  const startDragging = (event: React.MouseEvent) => {
    event.preventDefault()
    dragStateRef.current = { startY: event.clientY, startHeight: height }
    document.body.style.userSelect = 'none'

    const onMove = (moveEvent: MouseEvent) => {
      const state = dragStateRef.current
      if (!state) {
        return
      }
      const delta = state.startY - moveEvent.clientY
      setHeight(Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, state.startHeight + delta)))
    }
    const onUp = () => {
      dragStateRef.current = null
      document.body.style.userSelect = ''
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }

  const toggleHeight = () => {
    if (height === MIN_HEIGHT) {
      setHeight(lastHeightRef.current)
      return
    }
    lastHeightRef.current = height
    setHeight(MIN_HEIGHT)
  }

  const cloneWorkspace = async () => {
    const current = useDataStore.getState().workspaces.find((item) => item.id === workspaceId)
    if (!current) {
      toast.error('未找到该工作区')
      return
    }
    try {
      const created = await useDataStore.getState().workspace.create({
        name: `${current.name} - 副本`,
        positive: structuredClone(current.positive),
        negative: structuredClone(current.negative),
        tagIds: structuredClone(current.tagIds),
      })
      navigate(`/workspace/${created.id}`)
    } catch {
      toast.error('克隆工作区失败')
    }
  }

  const copyEditor = () => {
    const text = editorToString(value, true, removeLora, false)
    if (text.trim().length === 0) {
      toast.warning('没有可复制的文本')
      return
    }
    void copyText(text)
  }

  const addEol = () => {
    tagsRef.current?.commit()
    const next = structuredClone(value)
    next.push(newEolPromptTag())
    updateEditor(next)
  }

  return (
    <div className="shrink-0">
      <div
        className="mt-1 flex h-2 cursor-ns-resize items-center justify-center rounded-t-lg hover:[&>div]:bg-primary"
        onMouseDown={startDragging}
      >
        <div className="h-1 w-8 rounded bg-border" />
      </div>
      <div
        className="flex flex-col rounded-lg border border-border bg-card"
        style={{ height: `${height}px` }}
      >
        <div className="flex min-h-0 flex-1 flex-col gap-2 p-2">
          <div className="min-h-0 flex-1">
            {editMode ? (
              <textarea
                value={editorInput}
                spellCheck={false}
                onChange={(event) => setEditorInput(event.target.value)}
                className="size-full resize-none rounded-md border border-input bg-transparent px-2 py-1 font-mono text-xs outline-none focus-visible:border-ring"
              />
            ) : (
              <div className="size-full overflow-y-auto rounded-md border border-border">
                <DraggableTags
                  ref={tagsRef}
                  editor={value}
                  onChange={updateEditor}
                  searchText={searchText}
                  onSelectPrompt={onSelectPrompt}
                  onHistoryChange={setHistoryState}
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-0.5">
              <IconButton label="克隆工作区" onClick={() => void cloneWorkspace()}>
                <CopyPlus />
              </IconButton>
              <IconButton
                label="撤回 (Ctrl+Z)"
                disabled={!historyState.canUndo}
                onClick={() => tagsRef.current?.undo()}
              >
                <Undo2 />
              </IconButton>
              <IconButton
                label="重做 (Ctrl+Y)"
                disabled={!historyState.canRedo}
                onClick={() => tagsRef.current?.redo()}
              >
                <Redo2 />
              </IconButton>
              <div className="mx-1 h-5 w-px bg-border" />
              <IconButton
                label={editMode ? '显示模式' : '编辑模式'}
                onClick={switchEditMode}
              >
                <Pencil className={cn(editMode && 'text-primary')} />
              </IconButton>
              <IconButton label="复制" onClick={copyEditor}>
                <Copy />
              </IconButton>
              <div className="mx-1 h-5 w-px bg-border" />
              <Button variant="ghost" size="xs" className="italic" onClick={addEol}>
                EOL
              </Button>
            </div>

            <div className="relative min-w-0 flex-1">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="复制搜索内容"
                  className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  onClick={() => {
                    if (searchText.trim().length === 0) {
                      return
                    }
                    void copyText(searchText)
                  }}
                >
                  <CopyCheck className="size-3.5" />
                </button>
                <Input
                  value={searchText}
                  spellCheck={false}
                  placeholder="搜索或添加"
                  onChange={(event) => {
                    setSearchText(event.target.value)
                    setActiveSuggestion(-1)
                    setSuggestionsOpen(true)
                  }}
                  onFocus={() => {
                    if (blurTimerRef.current !== null) {
                      window.clearTimeout(blurTimerRef.current)
                      blurTimerRef.current = null
                    }
                    if (suggestions.length > 0) {
                      setSuggestionsOpen(true)
                    }
                  }}
                  onBlur={() => {
                    blurTimerRef.current = window.setTimeout(() => {
                      setSuggestionsOpen(false)
                      setActiveSuggestion(-1)
                    }, 150)
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowDown') {
                      event.preventDefault()
                      if (suggestions.length > 0) {
                        setSuggestionsOpen(true)
                        setActiveSuggestion((index) => Math.min(index + 1, suggestions.length - 1))
                      }
                    } else if (event.key === 'ArrowUp') {
                      event.preventDefault()
                      setActiveSuggestion((index) => Math.max(index - 1, 0))
                    } else if (event.key === 'Enter') {
                      if (suggestionsOpen && activeSuggestion >= 0 && activeSuggestion < suggestions.length) {
                        event.preventDefault()
                        confirmSearch(suggestions[activeSuggestion])
                        setSuggestionsOpen(false)
                        setActiveSuggestion(-1)
                      } else {
                        confirmSearch(searchText)
                        setSuggestionsOpen(false)
                      }
                    } else if (event.key === 'Escape') {
                      setSuggestionsOpen(false)
                      setActiveSuggestion(-1)
                      setSearchText('')
                    }
                  }}
                  className="h-7 text-xs"
                />
                {searchText.trim().length > 0 ? (
                  <button
                    type="button"
                    aria-label="确认添加"
                    className="shrink-0 rounded p-0.5 text-primary"
                    onClick={() => {
                      confirmSearch(searchText)
                      setSuggestionsOpen(false)
                    }}
                  >
                    <CircleCheck className="size-3.5" />
                  </button>
                ) : (
                  <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground/40" />
                )}
              </div>
              {suggestionsOpen && suggestions.length > 0 ? (
                <div className="absolute top-full right-0 left-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-md">
                  {suggestions.map((item, index) => (
                    <div
                      key={item}
                      onMouseDown={(event) => {
                        event.preventDefault()
                        confirmSearch(item)
                        setSuggestionsOpen(false)
                        setActiveSuggestion(-1)
                      }}
                      onMouseEnter={() => setActiveSuggestion(index)}
                      className={cn(
                        'cursor-pointer truncate rounded px-1.5 py-1 text-xs',
                        index === activeSuggestion && 'bg-accent',
                      )}
                    >
                      {item}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-1">
                <span className="text-[10px] text-muted-foreground">{removeLora ? 'LORA' : '保留'}</span>
                <Switch
                  size="sm"
                  checked={removeLora}
                  onCheckedChange={(checked) => setRemoveLora(checked)}
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[10px] text-muted-foreground">{isPositive ? 'POS' : 'NEG'}</span>
                <Switch
                  size="sm"
                  checked={isPositive}
                  onCheckedChange={(checked) => setIsPositive(checked)}
                />
              </div>
              <div className="mx-1 h-5 w-px bg-border" />
              <IconButton label="展开所有" onClick={() => tagsRef.current?.uncollapseAll()}>
                <Expand />
              </IconButton>
              <IconButton label="折叠所有" onClick={() => tagsRef.current?.collapseAll()}>
                <Shrink />
              </IconButton>
              <IconButton
                label={height === MIN_HEIGHT ? '展开编辑器' : '收起编辑器'}
                onClick={toggleHeight}
              >
                {height === MIN_HEIGHT ? <ChevronUp /> : <ChevronDown />}
              </IconButton>
              <Popover>
                <PopoverTrigger
                  render={
                    <Button variant="ghost" size="icon-xs" aria-label="操作说明">
                      <HelpCircle />
                    </Button>
                  }
                />
                <PopoverContent side="top" align="end" className="w-56">
                  <div className="mb-1 flex items-center gap-1 text-xs font-medium">
                    <Info className="size-3.5" />
                    操作说明
                  </div>
                  <div className="space-y-0.5 text-[11px] leading-5 text-muted-foreground">
                    <div>🖱️ 单击 — 编辑标签 / 折叠组</div>
                    <div>🖱️ 双击 — 切换禁用</div>
                    <div>🖱️ 右键 — 复制文本</div>
                    <div>🖱️ 中键 — 删除标签</div>
                    <div>🖱️ 悬停 — 打开菜单</div>
                    <div>⌨️ Ctrl+Z — 撤销</div>
                    <div>⌨️ Ctrl+Y — 重做</div>
                    <div>⌨️ Ctrl+/ — 快捷键帮助</div>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
})
