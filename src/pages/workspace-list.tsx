import { Copy, LayoutGrid, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { Navigator } from '@/components/navigator'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useDataStore } from '@/store/data'
import { confirm } from '@/store/dialog'

export function WorkspaceList() {
  const workspaces = useDataStore((state) => state.workspaces)
  const navigate = useNavigate()
  const [name, setName] = useState('')

  const sorted = useMemo(
    () => workspaces.toSorted((a, b) => b.updateTime - a.updateTime),
    [workspaces],
  )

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
      </Navigator>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {sorted.length === 0 ? (
          <EmptyState icon={LayoutGrid} title="暂无工作区" description="点击上方按钮新建工作区" />
        ) : (
          <div className="flex flex-col gap-1.5">
            {sorted.map((workspace) => (
              <div
                key={workspace.id}
                onClick={() => navigate(`/workspace/${workspace.id}`)}
                className="group flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2.5 transition-colors hover:bg-accent"
              >
                <span className="truncate text-sm font-medium">
                  {workspace.name || '未命名'}
                </span>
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
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
