import { ChevronsUpDown } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { matchTextPlus } from '@/lib/pinyin'
import { cn } from '@/lib/utils'

export interface ComboboxOption {
  value: string
  label: string
  description?: string
  keywords?: string
}

export interface ComboboxProps {
  options: ComboboxOption[]
  onSelect: (value: string, option: ComboboxOption) => void
  placeholder?: string
  searchPlaceholder?: string
  emptyText?: string
  className?: string
  contentClassName?: string
  icon?: ReactNode
  disabled?: boolean
}

export function Combobox({
  options,
  onSelect,
  placeholder = '查找…',
  searchPlaceholder = '搜索…',
  emptyText = '无匹配项',
  className,
  contentClassName,
  icon,
  disabled,
}: ComboboxProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const trimmed = query.trim()
    if (!trimmed) {
      return options
    }
    return options.filter(
      (item) =>
        matchTextPlus(item.label, trimmed) ||
        matchTextPlus(item.description ?? '', trimmed) ||
        matchTextPlus(item.keywords ?? '', trimmed),
    )
  }, [options, query])

  const handleSelect = (value: string) => {
    const option = options.find((item) => item.value === value)
    setOpen(false)
    setQuery('')
    if (option) {
      onSelect(value, option)
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) {
          setQuery('')
        }
      }}
    >
      <PopoverTrigger
        disabled={disabled}
        render={
          <button
            type="button"
            className={cn(
              'flex h-7 w-40 items-center gap-1 rounded-md border border-input bg-card px-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-accent aria-expanded:bg-accent',
              disabled && 'pointer-events-none opacity-50',
              className,
            )}
          />
        }
      >
        {icon ? <span className="shrink-0 text-muted-foreground">{icon}</span> : null}
        <span className="flex-1 truncate">{placeholder}</span>
        <ChevronsUpDown className="size-3 shrink-0 opacity-60" />
      </PopoverTrigger>
      <PopoverContent align="start" className={cn('w-72 p-0', contentClassName)}>
        <Command shouldFilter={false} className="flex flex-col">
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder={searchPlaceholder}
            className="h-8 border-b border-border text-xs"
          />
          <CommandList className="max-h-64 overflow-y-auto p-1">
            <CommandEmpty className="px-2 py-3 text-center text-xs text-muted-foreground">
              {emptyText}
            </CommandEmpty>
            <CommandGroup>
              {filtered.map((item) => (
                <CommandItem
                  key={item.value}
                  value={item.value}
                  onSelect={() => handleSelect(item.value)}
                  className="flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
                >
                  <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
                    <span className="truncate leading-4">{item.label}</span>
                    {item.description ? (
                      <span className="truncate text-[11px] leading-4 text-muted-foreground">
                        {item.description}
                      </span>
                    ) : null}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
