import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import 'dayjs/locale/zh-cn'
import { Copy, LayoutGrid, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { Navigator } from '@/components/navigator'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { UNCATEGORIZED, UNCATEGORIZED_LABEL } from '@/lib/models'
import type { PromptTag } from '@/lib/prompt-tag'
import { collectUsedPromptIds, promptTagLabel } from '@/lib/workspace-preview'
import { useDataStore } from '@/store/data'
import { confirm } from '@/store/dialog'

dayjs.extend(relativeTime)
dayjs.locale('zh-cn')

const PREVIEW_TAGS = 3
const PREVIEW_TEXTS = 3

export function WorkspaceList() {
  const workspaces = useDataStore((state) => state.workspaces)
  const prompts = useDataStore((state) => state.prompts)
  const tags = useDataStore((state) => state.tags)
  const navigate = useNavigate()
  const [name, setName] = useState('')

  const cards = useMemo(() => {
    const tagNames = new Map(tags.map((tag) => [tag.id, tag.text]))
    return workspaces.toSorted((a, b) => b.updateTime - a.updateTime).map((workspace) => {
      const positive = workspace.positive as PromptTag[]
      const negative = workspace.negative as PromptTag[]
      const entries: { id: string; label: string }[] = []
      const seen = new Set<string>()
      for (const id of workspace.tagIds) {
        if (seen.has(id)) {
          continue
        }
        seen.add(id)
        const label = id === UNCATEGORIZED ? UNCATEGORIZED_LABEL : tagNames.get(id)
        if (label) {
          entries.push({ id, label })
        }
      }
      const preview = positive
        .map(promptTagLabel)
        .filter((value): value is string => value !== null && value.length > 0)
        .slice(0, PREVIEW_TEXTS)
      return {
        workspace,
        entries,
        preview,
        promptCount: collectUsedPromptIds(positive, negative, prompts).length,
      }
    })
  }, [workspaces, prompts, tags])

  const createWorkspace = async () => {
    try {
      const workspace = await useDataStore.getState().workspace.create({ name: name.trim() })
      setName('')
      navigate(`/workspace/${workspace.id}`)
    } catch {
      toast.error('添加工作区失败')
    }
  }

  const copyWorkspace = async (id: string) => {
    const workspace = useDataStore.getState().workspaces.find((item) => item.id === id)
    if (!workspace) {
      toast.error('工作区不存在')
      return
    }
    let nextName = `${workspace.name} (副本)`
    const names = new Set(useDataStore.getState().workspaces.map((item) => item.name))
    while (names.has(nextName)) {
      nextName = `${nextName} (副本)`
    }
    try {
      await useDataStore.getState().workspace.create({
        name: nextName,
        positive: structuredClone(workspace.positive),
        negative: structuredClone(workspace.negative),
        tagIds: structuredClone(workspace.tagIds),
      })
      toast.success('工作区已复制')
    } catch {
      toast.error('复制工作区失败')
    }
  }

  const deleteWorkspace = async (id: string, label: string) => {
    const ok = await confirm({
      title: `删除工作区「${label}」？`,
      confirmText: '删除',
      danger: true,
    })
    if (!ok) {
      return
    }
    try {
      await useDataStore.getState().workspace.delete(id)
      toast.success('工作区已删除')
    } catch {
      toast.error('删除工作区失败')
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <Navigator>
        <Input
          value={name}
          spellCheck={false}
          placeholder="请输入工作区名称"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              void createWorkspace()
            }
          }}
          className="h-7 w-64 text-xs"
        />
        <Button size="sm" onClick={() => void createWorkspace()}>
          <Plus />
          添加工作区
        </Button>
        <span className="ml-auto text-[11px] text-muted-foreground">{cards.length} 个工作区</span>
      </Navigator>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {cards.length === 0 ? (
          <EmptyState icon={LayoutGrid} title="暂无工作区" description="点击上方按钮新建工作区" />
        ) : (
          <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
            {cards.map(({ workspace, entries, preview, promptCount }) => (
              <article
                key={workspace.id}
                onClick={() => navigate(`/workspace/${workspace.id}`)}
                className="material-panel group flex cursor-pointer flex-col gap-2 rounded-lg border border-border p-3 transition-colors hover:border-ring/50 hover:bg-accent/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary/12 text-primary">
                      <LayoutGrid className="size-3.5" />
                    </span>
                    <span className="truncate text-sm font-semibold">
                      {workspace.name || '未命名'}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="复制工作区"
                      onClick={(event) => {
                        event.stopPropagation()
                        void copyWorkspace(workspace.id)
                      }}
                    >
                      <Copy />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="删除工作区"
                      onClick={(event) => {
                        event.stopPropagation()
                        void deleteWorkspace(workspace.id, workspace.name || '未命名')
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>

                {entries.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1">
                    {entries.slice(0, PREVIEW_TAGS).map((entry) => (
                      <span
                        key={entry.id}
                        className="max-w-24 truncate rounded bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground"
                      >
                        {entry.label}
                      </span>
                    ))}
                    {entries.length > PREVIEW_TAGS ? (
                      <span className="text-[11px] text-muted-foreground">
                        +{entries.length - PREVIEW_TAGS}
                      </span>
                    ) : null}
                  </div>
                ) : (
                  <div className="text-[11px] text-muted-foreground">未关联标签</div>
                )}

                <p className="line-clamp-2 min-h-8 text-[11px] leading-4 text-muted-foreground">
                  {preview.length > 0 ? preview.join(' · ') : '编辑区还没有标签'}
                </p>

                <div className="mt-auto flex items-center gap-1.5 border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
                  <span>{entries.length} 标签</span>
                  <span className="opacity-40">·</span>
                  <span>{promptCount} 提示词</span>
                  <span className="opacity-40">·</span>
                  <span className="truncate">{dayjs(workspace.updateTime).fromNow()}更新</span>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
