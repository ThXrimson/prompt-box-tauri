import { ArrowDown, Check, Plus, Search, Tags, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { MultiSelect } from '@/components/multi-select'
import { Navigator } from '@/components/navigator'
import { PromptDetail } from '@/components/prompt-detail'
import { TagEditor } from '@/components/tag-editor'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { isCode } from '@/lib/errors'
import { UNCATEGORIZED, UNCATEGORIZED_LABEL } from '@/lib/models'
import { matchTextPlus } from '@/lib/pinyin'
import { cn } from '@/lib/utils'
import { useDataStore } from '@/store/data'
import { confirm } from '@/store/dialog'

type SortKind = 'text' | 'time'

export function PromptCollection() {
  const prompts = useDataStore((state) => state.prompts)
  const tags = useDataStore((state) => state.tags)

  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [filterTagIds, setFilterTagIds] = useState<string[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [sortKind, setSortKind] = useState<SortKind>('time')
  const [textAsc, setTextAsc] = useState(true)
  const [timeAsc, setTimeAsc] = useState(false)
  const [creating, setCreating] = useState(false)
  const [newPromptText, setNewPromptText] = useState('')
  const [tagDialogOpen, setTagDialogOpen] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const tagOptions = useMemo(
    () => [
      { value: UNCATEGORIZED, label: UNCATEGORIZED_LABEL },
      ...tags.map((tag) => ({ value: tag.id, label: tag.text })),
    ],
    [tags],
  )

  const visiblePrompts = useMemo(() => {
    const filterSet = new Set(filterTagIds)
    const query = debouncedSearch.trim().toLowerCase()
    return prompts
      .filter((prompt) => {
        if (query.length === 0) {
          return true
        }
        return (
          matchTextPlus(prompt.text.trim().toLowerCase(), query) ||
          matchTextPlus((prompt.translation ?? '').trim().toLowerCase(), query)
        )
      })
      .filter((prompt) => {
        if (filterSet.size === 0) {
          return true
        }
        if (filterSet.has(UNCATEGORIZED) && prompt.tagIds.length === 0) {
          return true
        }
        return prompt.tagIds.some((id) => filterSet.has(id))
      })
      .toSorted((a, b) => {
        if (sortKind === 'text') {
          return a.text.localeCompare(b.text) * (textAsc ? 1 : -1)
        }
        return (a.createTime - b.createTime) * (timeAsc ? 1 : -1)
      })
  }, [prompts, debouncedSearch, filterTagIds, sortKind, textAsc, timeAsc])

  const removePrompt = async (id: string) => {
    const ok = await confirm({
      title: '确定删除此提示词？',
      confirmText: '删除',
      danger: true,
    })
    if (!ok) {
      return
    }
    try {
      setSelectedId(null)
      await useDataStore.getState().prompt.delete(id)
      toast.success('成功删除提示词')
    } catch {
      toast.error('删除提示词失败，未知错误')
    }
  }

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' || !selectedId) {
        return
      }
      const target = event.target as HTMLElement | null
      const tagName = target?.tagName
      if (tagName === 'INPUT' || tagName === 'TEXTAREA' || target?.isContentEditable) {
        return
      }
      void removePrompt(selectedId)
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId])

  const confirmCreate = async () => {
    const text = newPromptText.trim()
    if (text.length === 0) {
      setCreating(false)
      setNewPromptText('')
      return
    }
    try {
      await useDataStore.getState().prompt.create({ text })
      setNewPromptText('')
      setCreating(false)
      toast.success('成功添加提示词')
    } catch (error) {
      toast.warning(isCode(error, 'EXISTS') ? '提示词已存在' : '添加提示词失败')
    }
  }

  const sortLabel =
    sortKind === 'text'
      ? `名称${textAsc ? '升序' : '降序'}`
      : `时间${timeAsc ? '升序' : '降序'}`

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <Navigator>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="outline" size="icon-sm" aria-label="排序">
                <ArrowDown />
              </Button>
            }
          />
          <DropdownMenuContent align="start">
            <DropdownMenuItem
              onClick={() => {
                if (sortKind === 'text') {
                  setTextAsc((value) => !value)
                } else {
                  setTimeAsc(true)
                  setSortKind('text')
                }
              }}
            >
              <span className={cn(sortKind === 'text' && 'text-primary')}>
                名称{textAsc ? '升序' : '降序'}
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                if (sortKind === 'time') {
                  setTimeAsc((value) => !value)
                } else {
                  setTextAsc(false)
                  setSortKind('time')
                }
              }}
            >
              <span className={cn(sortKind === 'time' && 'text-primary')}>
                时间{timeAsc ? '升序' : '降序'}
              </span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          variant="outline"
          size="icon-sm"
          aria-label="管理标签"
          onClick={() => setTagDialogOpen(true)}
        >
          <Tags />
        </Button>

        <MultiSelect
          className="w-60"
          options={tagOptions}
          value={filterTagIds}
          onChange={setFilterTagIds}
          placeholder="过滤标签"
          searchPlaceholder="搜索标签…"
        />

        <div data-search-input className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            spellCheck={false}
            placeholder="搜索提示词"
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setSearch('')
              }
            }}
            className="h-7 w-64 pl-7 text-xs"
          />
        </div>

        <span className="ml-auto text-[11px] text-muted-foreground">{sortLabel}</span>
      </Navigator>

      <div className="flex min-h-0 flex-1 gap-2">
        <div className="material-panel flex w-70 shrink-0 flex-col rounded-lg border border-border">
          <div className="border-b border-border p-2">
            {creating ? (
              <div className="flex items-center gap-1">
                <Input
                  autoFocus
                  value={newPromptText}
                  spellCheck={false}
                  placeholder="输入提示词后回车"
                  onChange={(event) => setNewPromptText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void confirmCreate()
                    } else if (event.key === 'Escape') {
                      setCreating(false)
                      setNewPromptText('')
                    }
                  }}
                  className="h-7 text-xs"
                />
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="确认"
                  onClick={() => void confirmCreate()}
                >
                  <Check />
                </Button>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="取消"
                  onClick={() => {
                    setCreating(false)
                    setNewPromptText('')
                  }}
                >
                  <X />
                </Button>
              </div>
            ) : (
              <Button className="h-7 w-full" size="sm" onClick={() => setCreating(true)}>
                <Plus />
                添加提示词
              </Button>
            )}
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-1">
            {visiblePrompts.length === 0 ? (
              <EmptyState icon={Search} title="暂无提示词" />
            ) : (
              visiblePrompts.map((prompt) => (
                <div
                  key={prompt.id}
                  onClick={() => setSelectedId(prompt.id)}
                  className={cn(
                    'group flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 transition-colors hover:bg-accent',
                    selectedId === prompt.id && 'bg-accent',
                  )}
                >
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-xs">{prompt.text}</span>
                    {prompt.translation ? (
                      <span className="truncate text-[11px] text-muted-foreground">
                        {prompt.translation}
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    aria-label="删除提示词"
                    onClick={(event) => {
                      event.stopPropagation()
                      void removePrompt(prompt.id)
                    }}
                    className={cn(
                      'shrink-0 rounded p-0.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-destructive',
                      selectedId === prompt.id && 'opacity-100',
                    )}
                  >
                    <Trash2 className="size-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="material-panel min-h-0 flex-1 rounded-lg border border-border p-3">
          {selectedId ? (
            <PromptDetail promptId={selectedId} />
          ) : (
            <EmptyState icon={Search} title="选择或添加提示词" description="左侧列表中选择一个提示词" />
          )}
        </div>
      </div>

      <Dialog open={tagDialogOpen} onOpenChange={setTagDialogOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>标签管理</DialogTitle>
          </DialogHeader>
          <TagEditor />
        </DialogContent>
      </Dialog>
    </div>
  )
}
