import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'

import { cn } from '@/lib/utils'

function pageItems(page: number, pageCount: number): (number | 'gap')[] {
  if (pageCount <= 7) {
    return Array.from({ length: pageCount }, (_, index) => index + 1)
  }
  const items: (number | 'gap')[] = [1]
  const start = Math.max(2, page - 1)
  const end = Math.min(pageCount - 1, page + 1)
  if (start > 2) {
    items.push('gap')
  }
  for (let index = start; index <= end; index++) {
    items.push(index)
  }
  if (end < pageCount - 1) {
    items.push('gap')
  }
  items.push(pageCount)
  return items
}

function PageJump({
  page,
  pageCount,
  onChange,
}: {
  page: number
  pageCount: number
  onChange: (page: number) => void
}) {
  const [draft, setDraft] = useState(String(page))

  useEffect(() => {
    setDraft(String(page))
  }, [page])

  const commit = () => {
    const parsed = Number.parseInt(draft, 10)
    if (Number.isNaN(parsed)) {
      setDraft(String(page))
      return
    }
    const next = Math.min(pageCount, Math.max(1, parsed))
    setDraft(String(next))
    if (next !== page) {
      onChange(next)
    }
  }

  return (
    <label className="ml-1 flex items-center gap-1 text-[11px] text-muted-foreground">
      跳至
      <input
        type="number"
        min={1}
        max={pageCount}
        value={draft}
        aria-label="跳转页码"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commit()
          } else if (event.key === 'Escape') {
            setDraft(String(page))
          }
        }}
        className="h-6 w-11 rounded border border-border bg-card text-center text-[11px] text-foreground tabular-nums outline-none focus-visible:border-ring [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      / {pageCount}
    </label>
  )
}

export function Pagination({
  page,
  pageCount,
  onChange,
  className,
  withJump = false,
}: {
  page: number
  pageCount: number
  onChange: (page: number) => void
  className?: string
  withJump?: boolean
}) {
  if (pageCount <= 1) {
    return null
  }
  const items = pageItems(page, pageCount)

  return (
    <div className={cn('flex items-center gap-1', className)}>
      <button
        type="button"
        aria-label="上一页"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
        className="flex size-6 items-center justify-center rounded border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
      >
        <ChevronLeft className="size-3.5" />
      </button>
      {items.map((item, index) =>
        item === 'gap' ? (
          <span key={`gap-${index}`} className="px-0.5 text-xs text-muted-foreground">
            …
          </span>
        ) : (
          <button
            key={item}
            type="button"
            aria-current={item === page ? 'page' : undefined}
            onClick={() => onChange(item)}
            className={cn(
              'h-6 min-w-6 rounded border px-1.5 text-xs transition-colors',
              item === page
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            {item}
          </button>
        ),
      )}
      <button
        type="button"
        aria-label="下一页"
        disabled={page >= pageCount}
        onClick={() => onChange(page + 1)}
        className="flex size-6 items-center justify-center rounded border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
      >
        <ChevronRight className="size-3.5" />
      </button>
      {withJump ? <PageJump page={page} pageCount={pageCount} onChange={onChange} /> : null}
    </div>
  )
}
