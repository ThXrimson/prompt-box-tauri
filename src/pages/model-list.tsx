import { Boxes, Check, Plus, Search, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { ModelDetail } from '@/components/model-detail'
import { Navigator } from '@/components/navigator'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { isCode } from '@/lib/errors'
import { matchTextPlus } from '@/lib/pinyin'
import { cn } from '@/lib/utils'
import { useDataStore } from '@/store/data'
import { confirm } from '@/store/dialog'

export function ModelList() {
  const models = useDataStore((state) => state.models)

  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const visibleModels = useMemo(() => {
    const query = debouncedSearch.trim().toLowerCase()
    return models
      .filter((model) => {
        if (query.length === 0) {
          return true
        }
        return (
          matchTextPlus(model.name.trim().toLowerCase(), query) ||
          model.tags.some((tag) => matchTextPlus(tag.trim().toLowerCase(), query))
        )
      })
      .toSorted((a, b) => a.name.localeCompare(b.name))
  }, [models, debouncedSearch])

  const removeModel = async (id: string) => {
    const ok = await confirm({
      title: '确定删除此模型？',
      description: '提示词和示例不会被删除，但会失去与此模型的关联',
      confirmText: '删除',
      danger: true,
    })
    if (!ok) {
      return
    }
    try {
      if (selectedId === id) {
        setSelectedId(null)
      }
      await useDataStore.getState().model.delete(id)
      toast.success('成功删除模型')
    } catch {
      toast.error('删除模型失败')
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
      void removeModel(selectedId)
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId])

  const confirmCreate = async () => {
    const name = newName.trim()
    if (name.length === 0) {
      setCreating(false)
      setNewName('')
      return
    }
    try {
      const created = await useDataStore.getState().model.create({ name })
      setSelectedId(created.id)
      setNewName('')
      setCreating(false)
      toast.success('成功添加模型')
    } catch (error) {
      toast.warning(isCode(error, 'EXISTS') ? '模型已存在' : '添加模型失败')
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <Navigator>
        <div data-search-input className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            spellCheck={false}
            placeholder="搜索模型名或标签"
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setSearch('')
              }
            }}
            className="h-7 w-72 pl-7 text-xs"
          />
        </div>
        <span className="ml-auto text-[11px] text-muted-foreground">{models.length} 个模型</span>
      </Navigator>

      <div className="flex min-h-0 flex-1 gap-2">
        <div className="material-panel flex w-70 shrink-0 flex-col rounded-lg border border-border">
          <div className="border-b border-border p-2">
            {creating ? (
              <div className="flex items-center gap-1">
                <Input
                  autoFocus
                  value={newName}
                  spellCheck={false}
                  placeholder="输入模型名后回车"
                  onChange={(event) => setNewName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void confirmCreate()
                    } else if (event.key === 'Escape') {
                      setCreating(false)
                      setNewName('')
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
                    setNewName('')
                  }}
                >
                  <X />
                </Button>
              </div>
            ) : (
              <Button className="h-7 w-full" size="sm" onClick={() => setCreating(true)}>
                <Plus />
                添加模型
              </Button>
            )}
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-1">
            {visibleModels.length === 0 ? (
              <EmptyState icon={Boxes} title="暂无模型" description="点击上方按钮添加模型" />
            ) : (
              visibleModels.map((model) => (
                <div
                  key={model.id}
                  onClick={() => setSelectedId(model.id)}
                  className={cn(
                    'group flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 transition-colors hover:bg-accent',
                    selectedId === model.id && 'bg-accent',
                  )}
                >
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-xs">{model.name}</span>
                    {model.tags.length > 0 ? (
                      <span className="truncate text-[11px] text-muted-foreground">
                        {model.tags.join(' · ')}
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    aria-label="删除模型"
                    onClick={(event) => {
                      event.stopPropagation()
                      void removeModel(model.id)
                    }}
                    className={cn(
                      'shrink-0 rounded p-0.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-destructive',
                      selectedId === model.id && 'opacity-100',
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
            <ModelDetail modelId={selectedId} />
          ) : (
            <EmptyState
              icon={Boxes}
              title="选择或添加模型"
              description="左侧列表中选择一个模型，或先添加模型"
            />
          )}
        </div>
      </div>
    </div>
  )
}
