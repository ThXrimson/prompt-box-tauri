import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'

import { cn } from '@/lib/utils'

function pageItems(page: number, pageCount: number): (number | 'gap')[] {
  if (pageCount <= 7) {
    return Array.from({ length: pageCount }, (_, index) => index + 1)
  }
  const items: (number | 'gap')[] = [1]
  const start = page <= 4 ? 2 : page >= pageCount - 3 ? pageCount - 4 : page - 1
  const end = page <= 4 ? 5 : page >= pageCount - 3 ? pageCount - 1 : page + 1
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
  size,
}: {
  page: number
  pageCount: number
  onChange: (page: number) => void
  size: 'sm' | 'default'
}) {
  const [draft, setDraft] = useState(String(page))

  useEffect(() => {
    setDraft(String(page))
  }, [page])

  const commit = () => {
    const parsed = Number(draft)
    if (!draft.trim() || !Number.isInteger(parsed)) {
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
    <form className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground"
      onSubmit={(event) => { event.preventDefault(); commit() }}>
      <label className="flex items-center gap-1.5">
        跳至
        <input
          type="text"
          inputMode="numeric"
          value={draft}
          aria-label="跳转页码"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setDraft(String(page))
          }}
          className={cn('w-12 rounded-md border border-input bg-card px-1 text-center text-xs text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring', size === 'default' ? 'h-9' : 'h-6')}
        />
        页
      </label>
      <button type="submit" className={cn('rounded-md border border-border px-2 text-foreground transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring outline-none', size === 'default' ? 'h-9' : 'h-6')}>
        前往
      </button>
    </form>
  )
}

export function Pagination({
  page,
  pageCount,
  onChange,
  className,
  withJump = false,
  size = 'sm',
}: {
  page: number
  pageCount: number
  onChange: (page: number) => void
  className?: string
  withJump?: boolean
  size?: 'sm' | 'default'
}) {
  if (pageCount <= 1) {
    return null
  }
  const items = pageItems(page, pageCount)

  return (
    <nav aria-label="分页" className={cn('flex flex-wrap items-center justify-center gap-x-4 gap-y-2', className)}>
      <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label="上一页"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
        className={cn('flex items-center justify-center gap-1 rounded-md border border-border text-foreground transition-colors hover:bg-accent outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35', size === 'default' ? 'h-9 px-2' : 'size-6')}
      >
        <ChevronLeft className="size-3.5" />
        {size === 'default' ? <span className="text-xs">上一页</span> : null}
      </button>
      {items.map((item, index) =>
        item === 'gap' ? (
          <span key={`gap-${index}`} aria-hidden className={cn('flex items-center justify-center text-xs text-muted-foreground', size === 'default' ? 'size-9' : 'w-4')}>
            …
          </span>
        ) : (
          <button
            key={item}
            type="button"
            aria-current={item === page ? 'page' : undefined}
            aria-label={`第 ${item} 页${item === page ? '，当前页' : ''}`}
            onClick={() => { if (item !== page) onChange(item) }}
            className={cn(
              'rounded-md border px-1.5 text-xs font-medium tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
              size === 'default' ? 'h-9 min-w-9' : 'h-6 min-w-6',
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
        className={cn('flex items-center justify-center gap-1 rounded-md border border-border text-foreground transition-colors hover:bg-accent outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35', size === 'default' ? 'h-9 px-2' : 'size-6')}
      >
        {size === 'default' ? <span className="text-xs">下一页</span> : null}
        <ChevronRight className="size-3.5" />
      </button>
      </div>
      {withJump ? <PageJump page={page} pageCount={pageCount} onChange={onChange} size={size} /> : null}
    </nav>
  )
}
