import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Check, Plus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { matchTextPlus } from '@/lib/pinyin'
import { cn } from '@/lib/utils'

export interface MultiSelectOption {
  value: string
  label: string
  keywords?: string
}

export interface MultiSelectProps {
  options: MultiSelectOption[]
  value: string[]
  onChange: (value: string[]) => void
  placeholder?: string
  searchPlaceholder?: string
  emptyText?: string
  header?: ReactNode
  creatable?: boolean
  onCreate?: (query: string) => void
  className?: string
  contentClassName?: string
  disabled?: boolean
}

export function MultiSelect({
  options,
  value,
  onChange,
  placeholder = '选择…',
  searchPlaceholder = '搜索…',
  emptyText = '无匹配项',
  header,
  creatable = false,
  onCreate,
  className,
  contentClassName,
  disabled,
}: MultiSelectProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const selected = useMemo(() => new Set(value), [value])
  const optionMap = useMemo(() => new Map(options.map((item) => [item.value, item])), [options])
  const filtered = useMemo(() => {
    const trimmed = query.trim()
    if (!trimmed) {
      return options
    }
    return options.filter(
      (item) => matchTextPlus(item.label, trimmed) || matchTextPlus(item.keywords ?? '', trimmed),
    )
  }, [options, query])

  const canCreate =
    creatable &&
    query.trim().length > 0 &&
    !options.some((item) => item.label === query.trim())

  const toggle = (id: string) => {
    const next = new Set(value)
    if (next.has(id)) {
      next.delete(id)
    } else {
      next.add(id)
    }
    onChange([...next])
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        render={
          <button
            type="button"
            className={cn(
              'flex h-7 min-w-24 max-w-full items-center gap-1 rounded-md border border-input bg-card px-1.5 text-left text-xs transition-colors hover:bg-accent aria-expanded:bg-accent',
              disabled && 'pointer-events-none opacity-50',
              className,
            )}
          />
        }
      >
        <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
          {value.length === 0 ? (
            <span className="truncate text-muted-foreground">{placeholder}</span>
          ) : (
            <>
              {value.slice(0, 2).map((id) => (
                <span
                  key={id}
                  className="max-w-24 truncate rounded bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground"
                >
                  {optionMap.get(id)?.label ?? id}
                </span>
              ))}
              {value.length > 2 ? (
                <span className="text-[11px] text-muted-foreground">+{value.length - 2}</span>
              ) : null}
            </>
          )}
        </span>
        {value.length > 0 ? (
          <span
            role="button"
            tabIndex={-1}
            aria-label="清空"
            className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
            onClick={(event) => {
              event.stopPropagation()
              onChange([])
            }}
          >
            <X className="size-3" />
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="start" className={cn('w-64 p-0', contentClassName)}>
        {header ? <div className="border-b border-border px-2 py-1.5">{header}</div> : null}
        <Command shouldFilter={false} className="flex flex-col">
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder={searchPlaceholder}
            className="h-8 border-b border-border text-xs"
          />
          <CommandList className="max-h-56 overflow-y-auto p-1">
            <CommandEmpty className="px-2 py-3 text-center text-xs text-muted-foreground">
              {emptyText}
            </CommandEmpty>
            <CommandGroup>
              {filtered.map((item) => {
                const active = selected.has(item.value)
                return (
                  <CommandItem
                    key={item.value}
                    value={item.value}
                    onSelect={() => toggle(item.value)}
                    className={cn(
                      'flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-xs',
                      'data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground',
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-3.5 shrink-0 items-center justify-center rounded-sm border border-input',
                        active && 'border-primary bg-primary text-primary-foreground',
                      )}
                    >
                      {active ? <Check className="size-3" /> : null}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </CommandItem>
                )
              })}
              {canCreate ? (
                <CommandItem
                  value={`__create__${query}`}
                  onSelect={() => {
                    onCreate?.(query.trim())
                    setQuery('')
                  }}
                  className="flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-xs data-[selected=true]:bg-accent"
                >
                  <Plus className="size-3.5" />
                  <span className="truncate">创建「{query.trim()}」</span>
                </CommandItem>
              ) : null}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
