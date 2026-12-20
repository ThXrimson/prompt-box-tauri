import {
  ChevronDown,
  ChevronUp,
  CircleCheck,
  ClipboardPaste,
  Code2,
  Copy,
  CopyCheck,
  CopyPlus,
  CornerDownLeft,
  Expand,
  HelpCircle,
  Info,
  Redo2,
  Shrink,
  Undo2,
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
import { PromptSourceEditor } from '@/components/prompt-source-editor'
import type { PromptSourceEditorHandle, SourceEditorError } from '@/components/prompt-source-editor'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { copyText, readClipboardText } from '@/lib/clipboard'
import { useEditorHistory } from '@/lib/history'
import { directionPatch } from '@/lib/prompt-editor'
import {
  editorToString,
  isGroupPromptTag,
  isLoraPromptTag,
  isLoraString,
  newEolPromptTag,
  normalizePromptTags,
  selectedTagsToString,
  stringToEditor,
  stringToLoraPromptTag,
  stringToSpecialPromptTag,
} from '@/lib/prompt-tag'
import type { GroupPromptTag, LoraPromptTag, PromptTag } from '@/lib/prompt-tag'
import {
  parseSource,
  serializeSource,
  serializeSourceFragment,
  sourceErrorAt,
  spliceSourceFragment,
} from '@/lib/prompt-source'
import type { SourceDocument, SourceMode } from '@/lib/prompt-source'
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
  copyStandard: () => void
  canUndo: boolean
  canRedo: boolean
}

interface LoraEntry {
  tag: LoraPromptTag
  group: GroupPromptTag | null
  groupDisabled: boolean
  effective: boolean
}

function collectLoraEntries(tags: PromptTag[]): LoraEntry[] {
  const entries: LoraEntry[] = []
  for (const tag of tags) {
    if (isLoraPromptTag(tag)) {
      entries.push({
        tag,
        group: null,
        groupDisabled: false,
        effective: !tag.disabled,
      })
      continue
    }
    if (isGroupPromptTag(tag)) {
      for (const sub of tag.subTags) {
        if (isLoraPromptTag(sub)) {
          entries.push({
            tag: sub,
            group: tag,
            groupDisabled: tag.disabled,
            effective: !sub.disabled && !tag.disabled,
          })
        }
      }
    }
  }
  return entries
}

function loraWeightOf(tag: LoraPromptTag): number {
  const parsed = Number.parseFloat(tag.weight)
  return Number.isFinite(parsed) ? parsed : 1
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
  active,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  active?: boolean
  children: React.ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={label}
            disabled={disabled}
            onClick={onClick}
            className={cn(active && 'text-primary')}
          />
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
  const [sourceMode, setSourceMode] = useState(false)
  const [sourceText, setSourceText] = useState('')
  const [sourceError, setSourceError] = useState<SourceEditorError | null>(null)
  const [sourceStatus, setSourceStatus] = useState({ text: '语法检查通过', bad: false })
  const [removeLora, setRemoveLora] = useState(false)
  const [loraOpen, setLoraOpen] = useState(false)
  const [height, setHeight] = useState(DEFAULT_HEIGHT)
  const [resizing, setResizing] = useState(false)
  const [searchText, setSearchText] = useState('')
  const [searchHistory, setSearchHistory] = useState<string[]>(loadSearchHistory)
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [activeSuggestion, setActiveSuggestion] = useState(-1)
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false })
  const sourceHistory = useEditorHistory(sourceText)
  const sourceEditAtRef = useRef(0)

  const tagsRef = useRef<DraggableTagsHandle | null>(null)
  const boxRef = useRef<HTMLDivElement | null>(null)
  const sourceEditorRef = useRef<PromptSourceEditorHandle | null>(null)
  const sourceTextareaRef = useRef<HTMLTextAreaElement | null>(null)
  const sourceOriginalRef = useRef('')
  const preSourceHeightRef = useRef(DEFAULT_HEIGHT)
  const lastHeightRef = useRef(DEFAULT_HEIGHT)
  const blurTimerRef = useRef<number | null>(null)
  const dragStateRef = useRef<{
    pointerId: number
    bottom: number
    grabOffset: number
    max: number
  } | null>(null)

  const value = useMemo<PromptTag[]>(() => {
    if (!workspace) {
      return []
    }
    return normalizePromptTags(isPositive ? workspace.positive : workspace.negative)
  }, [workspace, isPositive])

  const direction: SourceMode = isPositive ? 'positive' : 'negative'

  const specialTexts = useMemo(
    () => prompts.filter((item) => item.kind === 'special').map((item) => item.text),
    [prompts],
  )

  const loraEntries = useMemo(() => collectLoraEntries(value), [value])
  const enabledLoras = useMemo(
    () => loraEntries.filter((entry) => entry.effective),
    [loraEntries],
  )

  const updateEditor = useCallback(
    async (next: PromptTag[]) => {
      if (!workspace) {
        return
      }
      await useDataStore.getState().workspace.update({
        id: workspace.id,
        ...directionPatch(isPositive ? 'positive' : 'negative', next),
      })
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

  const validateSource = useCallback((text: string, report: boolean): SourceDocument | null => {
    try {
      const document = parseSource(text)
      if (report) {
        setSourceError(null)
        setSourceStatus({ text: '语法检查通过', bad: false })
      }
      return document
    } catch (error) {
      const info = sourceErrorAt(error)
      if (report) {
        setSourceError({ line: info.line, message: info.message })
        setSourceStatus({ text: '语法错误', bad: true })
      }
      return null
    }
  }, [])

  const getMaximalHeight = () => {
    const box = boxRef.current
    const outer = box?.parentElement
    const container = outer?.parentElement
    if (!box || !outer || !container) {
      const bottom = Math.min(box?.getBoundingClientRect().bottom ?? window.innerHeight, window.innerHeight)
      return Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, Math.floor(bottom - 16)))
    }
    const rect = container.getBoundingClientRect()
    const children = [...container.children]
    const header = children[0] as HTMLElement | undefined
    const gap = Number.parseFloat(getComputedStyle(container).rowGap) || 0
    const top =
      (header?.getBoundingClientRect().bottom ?? rect.top) +
      gap * Math.max(0, children.indexOf(outer))
    return Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, Math.floor(rect.bottom - top)))
  }

  useEffect(() => {
    if (!sourceMode) {
      return
    }
    if (sourceText === sourceOriginalRef.current) {
      setSourceError(null)
      setSourceStatus({ text: '语法检查通过', bad: false })
      return
    }
    const timer = window.setTimeout(() => {
      validateSource(sourceText, true)
    }, 180)
    return () => window.clearTimeout(timer)
  }, [sourceMode, sourceText, validateSource])

  const exitSourceMode = () => {
    setSourceMode(false)
    setHeight(Math.max(MIN_HEIGHT, Math.min(preSourceHeightRef.current, getMaximalHeight())))
    setSourceError(null)
    setSourceStatus({ text: '语法检查通过', bad: false })
    sourceTextareaRef.current?.blur()
  }

  const enterSourceMode = () => {
    const text = serializeSource({
      version: 1,
      mode: direction,
      tags: value,
    })
    preSourceHeightRef.current = height
    sourceOriginalRef.current = text
    sourceHistory.reset()
    sourceEditAtRef.current = 0
    setSourceText(text)
    setSourceError(null)
    setSourceStatus({ text: '语法检查通过', bad: false })
    setLoraOpen(false)
    setSuggestionsOpen(false)
    setHeight(getMaximalHeight())
    setSourceMode(true)
  }

  const applySource = () => {
    if (sourceText === sourceOriginalRef.current) {
      exitSourceMode()
      return
    }
    const document = validateSource(sourceText, true)
    if (!document) {
      toast.error('源码存在语法错误，未应用')
      return
    }
    if (document.mode !== direction) {
      toast.warning(
        `源码方向为 ${document.mode === 'positive' ? '正向' : '负向'}，已应用到当前方向`,
      )
    }
    tagsRef.current?.commit()
    updateEditor(document.tags)
    exitSourceMode()
    toast.success('已应用源码，可撤销')
  }

  const toggleSourceMode = () => {
    if (sourceMode) {
      applySource()
      return
    }
    enterSourceMode()
  }

  const formatSource = () => {
    const document = validateSource(sourceText, true)
    if (!document) {
      toast.error('源码存在语法错误，未格式化')
      return
    }
    const next = serializeSource({ ...document, mode: direction })
    if (next !== sourceText) {
      applySourceText(next)
    }
    setSourceStatus({ text: '已格式化', bad: false })
    toast.success('已按 PTS 规范格式化')
  }

  const copySourceText = () => {
    if (!validateSource(sourceText, true)) {
      toast.error('源码存在语法错误，未复制')
      return
    }
    void copyText(sourceText)
  }

  const copySourceStandard = () => {
    const document = validateSource(sourceText, true)
    if (!document) {
      toast.error('源码存在语法错误，未复制')
      return
    }
    const text = editorToString(document.tags, true, removeLora, false)
    if (text.trim().length === 0) {
      toast.warning('没有可复制的文本')
      return
    }
    void copyText(text)
  }

  const updateSourceText = (next: string) => {
    if (next === sourceText) {
      return
    }
    const now = performance.now()
    if (now - sourceEditAtRef.current > 500) {
      sourceHistory.commit()
    }
    sourceEditAtRef.current = now
    setSourceText(next)
  }

  const undoSource = () => {
    const previous = sourceHistory.undo()
    if (previous === null) {
      return
    }
    sourceEditAtRef.current = performance.now()
    setSourceText(previous)
  }

  const redoSource = () => {
    const next = sourceHistory.redo()
    if (next === null) {
      return
    }
    sourceEditAtRef.current = performance.now()
    setSourceText(next)
  }

  const applySourceText = (text: string) => {
    sourceHistory.commit()
    sourceEditAtRef.current = performance.now()
    setSourceText(text)
  }

  const pasteFromClipboard = async () => {
    const text = await readClipboardText()
    if (text === null) {
      return
    }
    if (text.trim().length === 0) {
      toast.warning('剪贴板中没有文本')
      return
    }
    if (sourceMode) {
      let tags: PromptTag[]
      try {
        tags = stringToEditor(text, specialTexts)
      } catch {
        toast.warning('无法解析粘贴的文本，请检查括号是否配对')
        return
      }
      if (tags.length === 0) {
        toast.warning('没有解析出可用标签')
        return
      }
      const textarea = sourceTextareaRef.current
      const start = textarea?.selectionStart ?? sourceText.length
      const end = textarea?.selectionEnd ?? sourceText.length
      const scrollTop = textarea?.scrollTop ?? 0
      const scrollLeft = textarea?.scrollLeft ?? 0
      const fragment = serializeSourceFragment(tags)
      const { text: next, caret } = spliceSourceFragment(sourceText, start, end, fragment)
      applySourceText(next)
      window.requestAnimationFrame(() => {
        const target = sourceTextareaRef.current
        if (!target) {
          return
        }
        target.focus()
        target.setSelectionRange(caret, caret)
        // 聚焦与设置选区会让浏览器把光标滚动进可视区；恢复粘贴前的滚动位置，避免跳到最后。
        target.scrollTop = scrollTop
        target.scrollLeft = scrollLeft
      })
      toast.success('已解析为源码')
      return
    }
    tagsRef.current?.appendStandardText(text)
  }

  const pasteRef = useRef(pasteFromClipboard)

  useEffect(() => {
    pasteRef.current = pasteFromClipboard
  })

  useEffect(() => {
    if (!sourceMode) {
      return
    }
    const handler = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey || event.metaKey) {
        return
      }
      const page = boxRef.current?.closest<HTMLElement>('[data-page]')
      if (!page || page.hidden) {
        return
      }
      const key = event.key.toLowerCase()
      if (key === 'f' && !event.shiftKey) {
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat) {
          sourceEditorRef.current?.openSearch()
        }
        return
      }
      if (key !== 'v' || !event.shiftKey) {
        return
      }
      const target = event.target instanceof HTMLElement ? event.target : null
      if (
        target &&
        target !== sourceTextareaRef.current &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
      ) {
        return
      }
      event.preventDefault()
      if (event.repeat) {
        return
      }
      void pasteRef.current()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [sourceMode])

  const switchSide = (positive: boolean) => {
    if (sourceMode) {
      toast.warning('源码模式下先退出，再切换正向/负向')
      return
    }
    if (positive === isPositive) {
      return
    }
    setIsPositive(positive)
    setHistoryState({ canUndo: false, canRedo: false })
    setLoraOpen(false)
  }

  const addPromptTag = (prompt: Prompt) => {
    if (sourceMode) {
      toast.warning('源码模式下先应用或退出，再添加标签')
      return
    }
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
      const tags = stringToEditor(prompt.text)
      const firstMono = tags.find((tag) => tag.kind === 'mono')
      if (firstMono) {
        firstMono.translation = prompt.translation
      }
      next.push(...tags)
    }
    updateEditor(next)
  }

  const copyStandard = () => {
    if (sourceMode) {
      copySourceStandard()
      return
    }
    const selectedIds = tagsRef.current?.getSelectedIds() ?? []
    const text =
      selectedIds.length > 0
        ? selectedTagsToString(value, selectedIds, removeLora)
        : editorToString(value, true, removeLora, false)
    if (text.trim().length === 0) {
      toast.warning('没有可复制的文本')
      return
    }
    void copyText(text)
  }

  useImperativeHandle(
    ref,
    () => ({
      addPromptTag,
      undo: () => {
        if (sourceMode) {
          undoSource()
        } else {
          tagsRef.current?.undo()
        }
      },
      redo: () => {
        if (sourceMode) {
          redoSource()
        } else {
          tagsRef.current?.redo()
        }
      },
      collapseAll: () => tagsRef.current?.collapseAll(),
      uncollapseAll: () => tagsRef.current?.uncollapseAll(),
      copyStandard,
      canUndo: sourceMode ? sourceHistory.canUndo : historyState.canUndo,
      canRedo: sourceMode ? sourceHistory.canRedo : historyState.canRedo,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [value, historyState, sourceMode, sourceHistory.canUndo, sourceHistory.canRedo, removeLora],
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
    if (sourceMode) {
      toast.warning('源码模式下先应用或退出，再添加标签')
      return
    }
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

  const startDragging = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !boxRef.current) {
      return
    }
    event.preventDefault()
    const rect = boxRef.current.getBoundingClientRect()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragStateRef.current = {
      pointerId: event.pointerId,
      bottom: rect.bottom,
      grabOffset: event.clientY - rect.top,
      max: getMaximalHeight(),
    }
    setResizing(true)
  }

  const moveDragging = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current
    if (!state || state.pointerId !== event.pointerId) {
      return
    }
    const next = state.bottom - event.clientY + state.grabOffset
    setHeight(Math.max(MIN_HEIGHT, Math.min(state.max, Math.round(next))))
  }

  const endDragging = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current?.pointerId !== event.pointerId) {
      return
    }
    dragStateRef.current = null
    setResizing(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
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
    if (sourceMode) {
      return
    }
    tagsRef.current?.commit()
    const next = structuredClone(value)
    next.push(newEolPromptTag())
    updateEditor(next)
  }

  const effectiveWeight = enabledLoras.reduce((sum, entry) => sum + loraWeightOf(entry.tag), 0)
  const totalWeight = loraEntries.reduce((sum, entry) => sum + loraWeightOf(entry.tag), 0)
  const loraSummary =
    loraEntries.length > 0
      ? `生效 ${enabledLoras.length}/${loraEntries.length} · 权重和 ${effectiveWeight.toFixed(2)}${
          enabledLoras.length !== loraEntries.length ? ` / 全部 ${totalWeight.toFixed(2)}` : ''
        }`
      : '当前方向没有 LoRA'

  return (
    <div className="shrink-0">
      <div
        ref={boxRef}
        className="material-panel relative flex flex-col rounded-lg border border-border"
        style={{ height: `${height}px` }}
      >
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="调整编辑器高度"
          title="拖动调整高度"
          className="absolute inset-x-0 top-0 z-20 flex h-3 cursor-ns-resize touch-none items-center justify-center hover:[&>div]:bg-primary"
          onPointerDown={startDragging}
          onPointerMove={moveDragging}
          onPointerUp={endDragging}
          onPointerCancel={endDragging}
          onLostPointerCapture={endDragging}
        >
          <div
            className={cn(
              'h-1 w-9 rounded-full bg-border/80 transition-colors',
              resizing && 'bg-primary',
            )}
          />
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-2 p-2 pt-3">
          <div
            className={cn(
              'min-h-0 flex-1',
              sourceMode ? 'hidden' : 'overflow-hidden rounded-md border border-border',
            )}
          >
            <div className="size-full overflow-y-auto">
              <DraggableTags
                key={`${workspaceId}:${isPositive ? 'positive' : 'negative'}`}
                ref={tagsRef}
                editor={value}
                onChange={updateEditor}
                searchText={searchText}
                onSelectPrompt={onSelectPrompt}
                onHistoryChange={setHistoryState}
                active={!sourceMode}
              />
            </div>
          </div>

          {sourceMode ? (
            <div className="min-h-0 flex-1">
              <PromptSourceEditor
                ref={sourceEditorRef}
                value={sourceText}
                textareaRef={sourceTextareaRef}
                error={sourceError}
                status={sourceStatus.text}
                statusBad={sourceStatus.bad}
                onChange={updateSourceText}
                onReplaceText={applySourceText}
                onFormat={formatSource}
                onApply={applySource}
                onCopySource={copySourceText}
                onCopyStandard={copySourceStandard}
                onUndo={undoSource}
                onRedo={redoSource}
                canUndo={sourceHistory.canUndo}
                canRedo={sourceHistory.canRedo}
              />
            </div>
          ) : null}

          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-0.5">
              <IconButton label="克隆工作区" onClick={() => void cloneWorkspace()}>
                <CopyPlus />
              </IconButton>
              <IconButton
                label="撤回 (Ctrl+Z)"
                disabled={sourceMode ? !sourceHistory.canUndo : !historyState.canUndo}
                onClick={() => (sourceMode ? undoSource() : tagsRef.current?.undo())}
              >
                <Undo2 />
              </IconButton>
              <IconButton
                label="重做 (Ctrl+Y)"
                disabled={sourceMode ? !sourceHistory.canRedo : !historyState.canRedo}
                onClick={() => (sourceMode ? redoSource() : tagsRef.current?.redo())}
              >
                <Redo2 />
              </IconButton>
              <div className="mx-1 h-5 w-px bg-border" />
              <IconButton
                label={sourceMode ? '应用源码并返回画布' : '源码模式'}
                active={sourceMode}
                onClick={toggleSourceMode}
              >
                <Code2 />
              </IconButton>
              <IconButton label="复制标准文本" onClick={copyEditor}>
                <Copy />
              </IconButton>
              <IconButton
                label={sourceMode ? '粘贴并解析为源码 (Ctrl+Shift+V)' : '粘贴标准文本'}
                onClick={() => void pasteFromClipboard()}
              >
                <ClipboardPaste />
              </IconButton>
              <div className="mx-1 h-5 w-px bg-border" />
              <Button
                variant="ghost"
                size="xs"
                className="italic"
                disabled={sourceMode}
                onClick={addEol}
              >
                EOL
              </Button>
            </div>

            <div className="relative min-w-0 flex-1">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="复制搜索内容"
                  disabled={sourceMode}
                  className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-40"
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
                  disabled={sourceMode}
                  placeholder={sourceMode ? '源码模式：应用后返回画布' : '搜索或添加'}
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
                      if (
                        suggestionsOpen &&
                        activeSuggestion >= 0 &&
                        activeSuggestion < suggestions.length
                      ) {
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
                {searchText.trim().length > 0 && !sourceMode ? (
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
              {suggestionsOpen && suggestions.length > 0 && !sourceMode ? (
                <div className="material-popover absolute right-0 bottom-full left-0 z-30 mb-1 max-h-56 overflow-y-auto rounded-md border border-border p-1">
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
              <div className="flex overflow-hidden rounded-md border border-border">
                <button
                  type="button"
                  disabled={sourceMode}
                  onClick={() => switchSide(true)}
                  className={cn(
                    'px-1.5 py-0.5 text-[11px] disabled:opacity-40',
                    isPositive
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-muted',
                  )}
                >
                  正向
                </button>
                <button
                  type="button"
                  disabled={sourceMode}
                  onClick={() => switchSide(false)}
                  className={cn(
                    'px-1.5 py-0.5 text-[11px] disabled:opacity-40',
                    !isPositive
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-muted',
                  )}
                >
                  负向
                </button>
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[10px] text-muted-foreground">
                  {removeLora ? '移除' : '保留'}
                </span>
                <Switch
                  size="sm"
                  checked={removeLora}
                  onCheckedChange={(checked) => setRemoveLora(checked)}
                />
              </div>
              {!sourceMode ? (
                <Popover open={loraOpen} onOpenChange={setLoraOpen}>
                  <PopoverTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="xs"
                        aria-label="当前 LoRA 情况"
                        className={cn('gap-1 px-1.5', loraOpen && 'text-primary')}
                      >
                        <span className="size-1.5 rounded-full bg-primary" />
                        LoRA
                        <span className="rounded bg-muted px-1 text-[10px] text-muted-foreground">
                          {loraEntries.length > 0
                            ? `${enabledLoras.length}/${loraEntries.length}`
                            : '0'}
                        </span>
                      </Button>
                    }
                  />
                  <PopoverContent side="top" align="end" className="w-80">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium">当前 LoRA</span>
                      <span className="flex-1" />
                      <span className="text-[10px] text-muted-foreground">{loraSummary}</span>
                    </div>
                    <div className="flex max-h-56 flex-col gap-1 overflow-y-auto">
                      {loraEntries.length === 0 ? (
                        <div className="py-3 text-center text-[11px] text-muted-foreground">
                          当前方向没有 LoRA。添加 LoRA 后会在这里列出。
                        </div>
                      ) : (
                        loraEntries.map((entry) => {
                          const status = entry.tag.disabled
                            ? '自身禁用'
                            : entry.groupDisabled
                              ? '组禁用'
                              : '生效'
                          return (
                            <div
                              key={entry.tag.id}
                              className={cn(
                                'flex items-center gap-2 rounded border border-border px-2 py-1',
                                !entry.effective && 'opacity-60',
                              )}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1 text-[11px]">
                                  <span className="truncate font-medium">{entry.tag.text}</span>
                                  <span className="rounded bg-foreground/10 px-1 text-[10px]">
                                    x{loraWeightOf(entry.tag)}
                                  </span>
                                </div>
                                <div className="truncate text-[10px] text-muted-foreground">
                                  {entry.group ? `组 ${entry.group.text}` : '顶层'} ·{' '}
                                  {entry.effective ? '参与标准文本' : '不参与标准文本'}
                                </div>
                              </div>
                              <span
                                className={cn(
                                  'shrink-0 rounded px-1 py-0.5 text-[10px]',
                                  entry.effective
                                    ? 'bg-tag-unselected text-tag-unselected-foreground'
                                    : 'bg-tag-disabled text-tag-disabled-foreground',
                                )}
                              >
                                {status}
                              </span>
                            </div>
                          )
                        })
                      )}
                    </div>
                  </PopoverContent>
                </Popover>
              ) : null}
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
                <PopoverContent side="top" align="end" className="w-64">
                  <div className="mb-1 flex items-center gap-1 text-xs font-medium">
                    <Info className="size-3.5" />
                    操作说明
                  </div>
                  <div className="space-y-0.5 text-[11px] leading-5 text-muted-foreground">
                    <div>单击 — 选中并打开检查器</div>
                    <div>双击 — 原地编辑</div>
                    <div>Ctrl/Cmd + 单击 — 多选</div>
                    <div>拖动 — 排序 / 移入组</div>
                    <div>空格 — 启用 / 禁用</div>
                    <div>D — 删除；G — 建组 / 解组</div>
                    <div>Q / E — 权重减 / 加 0.1</div>
                    <div>R — 清除括号 / LoRA 权重</div>
                    <div>Ctrl+Z / Ctrl+Y — 撤销 / 重做</div>
                    <div>Ctrl + / — 快捷键帮助</div>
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
