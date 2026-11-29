import { useMemo, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const TOKEN_RE =
  /(lora|special|eol)\b|"(?:\\.|[^"\\])*"|\b(?:w|b|t)=|\b(?:off|collapsed)\b|[{}]|,/g

function highlightLine(line: string): ReactNode[] {
  if (/^\s*#/.test(line)) {
    return [
      <span key="comment" className="text-muted-foreground/80 italic">
        {line}
      </span>,
    ]
  }
  const nodes: ReactNode[] = []
  let cursor = 0
  let key = 0
  const push = (value: ReactNode, className?: string) => {
    nodes.push(
      <span key={key} className={className}>
        {value}
      </span>,
    )
    key += 1
  }
  for (const match of line.matchAll(TOKEN_RE)) {
    const index = match.index ?? 0
    if (index > cursor) {
      push(line.slice(cursor, index))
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
    cursor = index + token.length
  }
  if (cursor < line.length) {
    push(line.slice(cursor))
  }
  return nodes.length > 0 ? nodes : [' ']
}

export interface SourceEditorError {
  line: number
  message: string
}

export interface PromptSourceEditorProps {
  value: string
  textareaRef: RefObject<HTMLTextAreaElement | null>
  error: SourceEditorError | null
  status: string
  statusBad: boolean
  onChange: (value: string) => void
  onFormat: () => void
  onApply: () => void
  onCopySource: () => void
  onCopyStandard: () => void
}

export function PromptSourceEditor({
  value,
  textareaRef,
  error,
  status,
  statusBad,
  onChange,
  onFormat,
  onApply,
  onCopySource,
  onCopyStandard,
}: PromptSourceEditorProps) {
  const gutterRef = useRef<HTMLDivElement | null>(null)
  const highlightRef = useRef<HTMLPreElement | null>(null)
  const [composing, setComposing] = useState(false)
  const lines = useMemo(() => value.split('\n').map(highlightLine), [value])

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

      <div className="flex min-h-0 flex-1 overflow-hidden rounded-md border border-border bg-background font-mono text-xs leading-5">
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
            onKeyDown={(event) => {
              const key = event.key.toLowerCase()
              if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
                event.stopPropagation()
              }
            }}
            className={cn(
              'absolute inset-0 resize-none overflow-auto bg-transparent py-1 pr-2 pl-2 font-mono text-xs leading-5 outline-none selection:bg-primary/30',
              composing ? 'text-foreground' : 'text-transparent caret-foreground',
            )}
          />
        </div>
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
}
