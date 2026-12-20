import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { forwardRef, useId, useImperativeHandle, useMemo, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'

import { useTextEditingHistory } from '@/components/text-context-menu'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { findSourceMatches, replaceSourceMatches } from '@/lib/prompt-source'
import { cn } from '@/lib/utils'

const TOKEN_RE =
  /(lora|special|eol)\b|"(?:\\.|[^"\\])*"|\b(?:w|b|t)=|\b(?:off|collapsed)\b|[{}]|,/g

const EMPTY_RANGES: MatchRange[] = []

interface MatchRange {
  start: number
  end: number
  active: boolean
}

function highlightLine(line: string, ranges: MatchRange[]): ReactNode[] {
  const nodes: ReactNode[] = []
  let key = 0
  let offset = 0
  const push = (value: string, className?: string) => {
    const tokenStart = offset
    offset += value.length
    if (ranges.length === 0) {
      nodes.push(
        <span key={key} className={className}>
          {value}
        </span>,
      )
      key += 1
      return
    }
    let cursor = 0
    for (const range of ranges) {
      if (range.end <= tokenStart || range.start >= tokenStart + value.length) {
        continue
      }
      const start = Math.max(range.start - tokenStart, cursor)
      const end = Math.min(range.end - tokenStart, value.length)
      if (end <= start) {
        continue
      }
      if (start > cursor) {
        nodes.push(
          <span key={key} className={className}>
            {value.slice(cursor, start)}
          </span>,
        )
        key += 1
      }
      nodes.push(
        <span
          key={key}
          className={cn(className, range.active ? 'bg-primary/40' : 'bg-primary/20')}
        >
          {value.slice(start, end)}
        </span>,
      )
      key += 1
      cursor = end
    }
    if (cursor < value.length) {
      nodes.push(
        <span key={key} className={className}>
          {value.slice(cursor)}
        </span>,
      )
      key += 1
    }
  }
  if (/^\s*#/.test(line)) {
    push(line, 'text-muted-foreground/80 italic')
    return nodes.length > 0 ? nodes : [' ']
  }
  for (const match of line.matchAll(TOKEN_RE)) {
    const index = match.index ?? 0
    if (index > offset) {
      push(line.slice(offset, index))
    }
    const token = match[0]
    if (token.startsWith('"')) {
      push('"', 'text-muted-foreground')
      push(token.slice(1, -1), 'text-tag-unselected-accent')
      push('"', 'text-muted-foreground')
    } else if (token === '{' || token === '}') {
      push(token, 'text-primary font-semibold')
    } else if (token === ',') {
      push(token, 'text-muted-foreground')
    } else if (/^(lora|special|eol)$/.test(token)) {
      push(token, 'text-primary font-medium')
    } else {
      push(token, 'text-tag-special-accent')
    }
    offset = index + token.length
  }
  if (offset < line.length) {
    push(line.slice(offset))
  }
  return nodes.length > 0 ? nodes : [' ']
}

export interface SourceEditorError {
  line: number
  message: string
}

export interface PromptSourceEditorHandle {
  openSearch: () => void
}

export interface PromptSourceEditorProps {
  value: string
  textareaRef: RefObject<HTMLTextAreaElement | null>
  error: SourceEditorError | null
  status: string
  statusBad: boolean
  onChange: (value: string) => void
  onReplaceText: (value: string) => void
  onFormat: () => void
  onApply: () => void
  onCopySource: () => void
  onCopyStandard: () => void
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
}

export const PromptSourceEditor = forwardRef<PromptSourceEditorHandle, PromptSourceEditorProps>(
  function PromptSourceEditor(
    {
      value,
      textareaRef,
      error,
      status,
      statusBad,
      onChange,
      onReplaceText,
      onFormat,
      onApply,
      onCopySource,
      onCopyStandard,
      onUndo,
      onRedo,
      canUndo,
      canRedo,
    },
    ref,
  ) {
    const gutterRef = useRef<HTMLDivElement | null>(null)
    const highlightRef = useRef<HTMLPreElement | null>(null)
    const searchInputRef = useRef<HTMLInputElement | null>(null)
    const [composing, setComposing] = useState(false)
    const [searchOpen, setSearchOpen] = useState(false)
    const replaceFieldsId = useId()
    const [replaceOpen, setReplaceOpen] = useState(false)
    const [query, setQuery] = useState('')
    const [replacement, setReplacement] = useState('')
    const [activeIndex, setActiveIndex] = useState(0)
    useTextEditingHistory(textareaRef, {
      replace: onReplaceText, undo: onUndo, redo: onRedo, canUndo, canRedo,
    })

    const matches = useMemo(
      () => (searchOpen ? findSourceMatches(value, query) : []),
      [searchOpen, value, query],
    )
    const activeMatch = matches.length === 0 ? -1 : Math.min(activeIndex, matches.length - 1)

    const rangesByLine = useMemo(() => {
      if (!searchOpen || matches.length === 0) {
        return null
      }
      const result: MatchRange[][] = value.split('\n').map(() => [])
      let line = 0
      let lineStart = 0
      for (let i = 0; i < matches.length; i += 1) {
        const start = matches[i]
        for (;;) {
          const nextBreak = value.indexOf('\n', lineStart)
          if (nextBreak === -1 || start < nextBreak) {
            break
          }
          lineStart = nextBreak + 1
          line += 1
        }
        result[line].push({
          start: start - lineStart,
          end: start - lineStart + query.length,
          active: i === activeMatch,
        })
      }
      return result
    }, [searchOpen, matches, query.length, activeMatch, value])

    const lines = useMemo(() => value.split('\n').map((line, index) =>
      highlightLine(line, rangesByLine?.[index] ?? EMPTY_RANGES),
    ), [value, rangesByLine])

    const syncScroll = () => {
      const textarea = textareaRef.current
      if (!textarea) {
        return
      }
      if (gutterRef.current) {
        gutterRef.current.scrollTop = textarea.scrollTop
      }
      if (highlightRef.current) {
        highlightRef.current.scrollTop = textarea.scrollTop
        highlightRef.current.scrollLeft = textarea.scrollLeft
      }
    }

    const revealMatch = (start: number, length: number, source = value) => {
      const textarea = textareaRef.current
      if (!textarea) {
        return
      }
      textarea.setSelectionRange(start, start + length)
      const style = window.getComputedStyle(textarea)
      const lineHeight = Number.parseFloat(style.lineHeight) || 20
      const paddingTop = Number.parseFloat(style.paddingTop) || 0
      let line = 0
      for (
        let index = source.indexOf('\n');
        index !== -1 && index < start;
        index = source.indexOf('\n', index + 1)
      ) {
        line += 1
      }
      const top = line * lineHeight + paddingTop
      const bottom = top + lineHeight
      const viewBottom = textarea.scrollTop + textarea.clientHeight
      if (top < textarea.scrollTop) {
        textarea.scrollTop = Math.max(0, top - paddingTop)
      } else if (bottom > viewBottom) {
        textarea.scrollTop = Math.max(0, bottom - textarea.clientHeight + paddingTop)
      }
      syncScroll()
    }

    const changeQuery = (next: string) => {
      setQuery(next)
      const list = findSourceMatches(value, next)
      if (list.length === 0) {
        setActiveIndex(0)
        return
      }
      const caret = textareaRef.current?.selectionStart ?? 0
      const found = list.findIndex((position) => position >= caret)
      const index = found === -1 ? 0 : found
      setActiveIndex(index)
      revealMatch(list[index], next.length)
    }

    const stepMatch = (delta: number) => {
      if (matches.length === 0) {
        return
      }
      const index = ((activeMatch + delta) % matches.length + matches.length) % matches.length
      setActiveIndex(index)
      revealMatch(matches[index], query.length)
    }

    const replaceCurrent = () => {
      if (activeMatch < 0) {
        return
      }
      const start = matches[activeMatch]
      const next = `${value.slice(0, start)}${replacement}${value.slice(start + query.length)}`
      onReplaceText(next)
      const list = findSourceMatches(next, query)
      if (list.length === 0) {
        setActiveIndex(0)
        return
      }
      const caret = start + replacement.length
      const found = list.findIndex((position) => position >= caret)
      const index = found === -1 ? 0 : found
      setActiveIndex(index)
      window.requestAnimationFrame(() => revealMatch(list[index], query.length, next))
    }

    const replaceAll = () => {
      if (matches.length === 0) {
        return
      }
      const next = replaceSourceMatches(value, matches, query.length, replacement)
      onReplaceText(next)
      setActiveIndex(0)
      const list = findSourceMatches(next, query)
      if (list.length > 0) {
        window.requestAnimationFrame(() => revealMatch(list[0], query.length, next))
      }
    }

    const openSearch = () => {
      if (!searchOpen) {
        const textarea = textareaRef.current
        if (textarea && textarea.selectionStart !== textarea.selectionEnd) {
          const selected = value.slice(textarea.selectionStart, textarea.selectionEnd)
          if (selected.length > 0 && !selected.includes('\n')) {
            setQuery(selected)
          }
        }
      }
      setSearchOpen(true)
      window.requestAnimationFrame(() => {
        const input = searchInputRef.current
        if (!input) {
          return
        }
        input.focus()
        input.select()
      })
    }

    const closeSearch = () => {
      setSearchOpen(false)
      textareaRef.current?.focus()
    }

    useImperativeHandle(ref, () => ({ openSearch }))

    return (
      <div className="flex h-full min-h-0 flex-col gap-1">
        <div className="flex items-center gap-1.5 text-[11px]">
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            PTS v1
          </span>
          <span className={cn(statusBad ? 'text-destructive' : 'text-tag-unselected')}>
            {status}
          </span>
          <span className="flex-1" />
          <Button variant="ghost" size="xs" onClick={onFormat}>
            格式化
          </Button>
          <Button variant="ghost" size="xs" onClick={onCopySource}>
            复制源码
          </Button>
          <Button variant="ghost" size="xs" onClick={onCopyStandard}>
            复制标准文本
          </Button>
          <Button variant="secondary" size="xs" onClick={onApply}>
            应用
          </Button>
        </div>

        <div className="relative flex min-h-0 flex-1 overflow-hidden rounded-md border border-border bg-background font-mono text-xs leading-5">
          <div
            ref={gutterRef}
            aria-hidden
            className="w-10 shrink-0 overflow-hidden border-r border-border bg-muted/40 py-1 text-right text-muted-foreground select-none"
          >
            {lines.map((_, index) => (
              <div
                key={index}
                className={cn(
                  'h-5 px-1.5 leading-5',
                  error?.line === index + 1 && 'bg-destructive/15 font-semibold text-destructive',
                )}
              >
                {index + 1}
              </div>
            ))}
          </div>
          <div className="relative min-w-0 flex-1">
            <pre
              ref={highlightRef}
              aria-hidden
              className={cn(
                'pointer-events-none absolute inset-0 overflow-hidden px-2 py-1 font-mono text-xs leading-5 select-none',
                composing && 'opacity-0',
              )}
            >
              {lines.map((tokens, index) => (
                <div
                  key={index}
                  className={cn(
                    'h-5 whitespace-pre leading-5',
                    error?.line === index + 1 && 'bg-destructive/10',
                  )}
                >
                  {tokens}
                </div>
              ))}
            </pre>
            <textarea
              ref={textareaRef}
              value={value}
              wrap="off"
              spellCheck={false}
              aria-label="PTS 源码"
              onChange={(event) => onChange(event.target.value)}
              onScroll={syncScroll}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={() => setComposing(false)}
              className={cn(
                'absolute inset-0 resize-none overflow-auto bg-transparent py-1 pr-2 pl-2 font-mono text-xs leading-5 outline-none selection:bg-primary/30',
                composing ? 'text-foreground' : 'text-transparent caret-foreground',
              )}
            />
          </div>

          {searchOpen ? (
            <section
              aria-label="源码查找与替换"
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault()
                  event.stopPropagation()
                  closeSearch()
                }
              }}
              className="material-popover absolute top-2 right-2 z-10 w-88 max-w-[calc(100%-1rem)] max-h-[calc(100%-1rem)] overflow-auto rounded-lg border border-border font-sans"
            >
              <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-1.5">
                <h3 className="text-xs font-semibold">查找源码</h3>
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="xs" aria-expanded={replaceOpen} aria-controls={replaceFieldsId}
                    onClick={() => setReplaceOpen((open) => !open)}>
                    {replaceOpen ? '收起替换' : '替换'}
                  </Button>
                  <Button variant="ghost" size="icon-xs" aria-label="关闭搜索" title="关闭搜索 (Esc)" onClick={closeSearch}>
                    <X />
                  </Button>
                </div>
              </div>
              <div className="space-y-2 p-3">
                <div className="flex items-center gap-1.5">
                  <Input
                    ref={searchInputRef}
                    value={query}
                    spellCheck={false}
                    placeholder="在源码中搜索…"
                    aria-label="在源码中搜索"
                    className="h-8 min-w-0 flex-1 px-2 text-xs"
                    onChange={(event) => changeQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                        event.preventDefault()
                        stepMatch(event.shiftKey ? -1 : 1)
                      }
                    }}
                  />
                  <Button variant="ghost" size="icon-xs" className="size-8 shrink-0 border border-border"
                    aria-label="上一个匹配" title="上一个匹配 (Shift+Enter)" disabled={matches.length === 0}
                    onClick={() => stepMatch(-1)}><ChevronUp /></Button>
                  <Button variant="ghost" size="icon-xs" className="size-8 shrink-0 border border-border"
                    aria-label="下一个匹配" title="下一个匹配 (Enter)" disabled={matches.length === 0}
                    onClick={() => stepMatch(1)}><ChevronDown /></Button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
                  <span aria-live="polite" className={cn('tabular-nums', query.length > 0 && matches.length === 0 && 'text-destructive')}>
                    {query.length === 0 ? '输入关键词查找' : matches.length === 0 ? '没有匹配结果' : `第 ${activeMatch + 1} 项，共 ${matches.length} 项`}
                  </span>
                  <span title="Enter 下一项，Shift+Enter 上一项">Enter / Shift+Enter</span>
                </div>
                {replaceOpen ? (
                  <div id={replaceFieldsId} className="space-y-2 border-t border-border pt-2">
                    <label className="block space-y-1 text-[11px] text-muted-foreground">
                      <span>替换为</span>
                      <Input
                        value={replacement}
                        spellCheck={false}
                        placeholder="替换为…"
                        aria-label="替换内容"
                        className="h-8 min-w-0 px-2 text-xs"
                        onChange={(event) => setReplacement(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                            event.preventDefault()
                            replaceCurrent()
                          }
                        }}
                      />
                    </label>
                    <div className="flex items-center justify-end gap-2">
                      <Button variant="secondary" size="sm" title="替换当前匹配 (Enter)"
                        disabled={matches.length === 0} onClick={replaceCurrent}>替换当前</Button>
                      <Button variant="outline" size="sm" title="替换全部匹配"
                        disabled={matches.length === 0} onClick={replaceAll}>全部替换</Button>
                    </div>
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}
        </div>

        <div
          className={cn(
            'min-h-4 truncate text-[11px]',
            error ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {error
            ? `第 ${error.line} 行：${error.message}`
            : '默认普通标签 · 行尾 { 即组 · 标准文本会移除禁用项；复制源码才保留状态。'}
        </div>
      </div>
    )
  },
)
