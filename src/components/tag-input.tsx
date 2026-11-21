import { Copy, X } from 'lucide-react'
import { useState } from 'react'

import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/utils'

export function TagInput({
  value,
  onChange,
  placeholder = '输入后回车添加',
  className,
}: {
  value: string[]
  onChange: (value: string[]) => void
  placeholder?: string
  className?: string
}) {
  const [draft, setDraft] = useState('')

  const commit = () => {
    const text = draft.trim()
    if (text.length === 0) {
      return
    }
    setDraft('')
    if (value.includes(text)) {
      return
    }
    onChange([...value, text])
  }

  return (
    <div
      className={cn(
        'flex min-h-7 w-full flex-wrap items-center gap-1 rounded-md border border-input bg-card px-1.5 py-1',
        className,
      )}
    >
      {value.map((text) => (
        <span
          key={text}
          className="group inline-flex items-center gap-0.5 rounded bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground"
        >
          <span className="max-w-40 truncate">{text}</span>
          <button
            type="button"
            aria-label="复制"
            className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
            onClick={() => void copyText(text)}
          >
            <Copy className="size-2.5" />
          </button>
          <button
            type="button"
            aria-label="移除"
            className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
            onClick={() => onChange(value.filter((item) => item !== text))}
          >
            <X className="size-2.5" />
          </button>
        </span>
      ))}
      <input
        value={draft}
        placeholder={value.length === 0 ? placeholder : ''}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ',') {
            event.preventDefault()
            commit()
          } else if (event.key === 'Backspace' && draft === '' && value.length > 0) {
            onChange(value.slice(0, -1))
          }
        }}
        onBlur={commit}
        className="min-w-24 flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground"
      />
    </div>
  )
}
