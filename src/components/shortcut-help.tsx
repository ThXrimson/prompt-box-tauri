import { useMemo, useState } from 'react'

import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export interface ShortcutDef {
  id: string
  keys: string
  description: string
  category: string
  when?: string
}

export const SHORTCUTS: ShortcutDef[] = [
  { id: 'nav-prompt', keys: 'Ctrl+1', description: '提示词库', category: '导航' },
  { id: 'nav-workspace', keys: 'Ctrl+2', description: '工作区', category: '导航' },
  { id: 'nav-examples', keys: 'Ctrl+3', description: '示例', category: '导航' },
  { id: 'nav-models', keys: 'Ctrl+4', description: '模型', category: '导航' },
  { id: 'global-search', keys: 'Ctrl+F', description: '搜索', category: '全局' },
  { id: 'shortcut-help', keys: 'Ctrl+/', description: '快捷键帮助', category: '全局' },
  { id: 'editor-undo', keys: 'Ctrl+Z', description: '撤回', category: '编辑器', when: '工作区页面' },
  { id: 'editor-redo', keys: 'Ctrl+Y', description: '重做', category: '编辑器', when: '工作区页面' },
  {
    id: 'tag-single-click',
    keys: '单击',
    description: '折叠/展开组',
    category: '标签操作',
    when: '工作区编辑器',
  },
  {
    id: 'tag-double-click',
    keys: '双击',
    description: '切换禁用',
    category: '标签操作',
    when: '工作区编辑器',
  },
  {
    id: 'tag-right-click',
    keys: '右键',
    description: '复制文本',
    category: '标签操作',
    when: '工作区编辑器',
  },
  {
    id: 'tag-middle-click',
    keys: '中键',
    description: '删除标签',
    category: '标签操作',
    when: '工作区编辑器',
  },
  {
    id: 'tag-hover-menu',
    keys: '悬停',
    description: '打开菜单(含编辑)',
    category: '标签操作',
    when: '工作区编辑器',
  },
]

export function ShortcutHelp({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [query, setQuery] = useState('')

  const groups = useMemo(() => {
    const trimmed = query.trim().toLowerCase()
    const filtered = trimmed
      ? SHORTCUTS.filter(
          (item) =>
            item.description.toLowerCase().includes(trimmed) ||
            item.keys.toLowerCase().includes(trimmed) ||
            item.category.toLowerCase().includes(trimmed),
        )
      : SHORTCUTS
    const map = new Map<string, ShortcutDef[]>()
    for (const item of filtered) {
      const list = map.get(item.category) ?? []
      list.push(item)
      map.set(item.category, list)
    }
    return [...map.entries()]
  }, [query])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>快捷键</DialogTitle>
        </DialogHeader>
        <Input
          value={query}
          placeholder="搜索快捷键…"
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
          {groups.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">无匹配项</div>
          ) : (
            groups.map(([category, items]) => (
              <div key={category} className="space-y-1">
                <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                  {category}
                </div>
                {items.map((item) => (
                  <div
                    key={item.id}
                    className={cn('flex items-center justify-between gap-2 rounded px-1.5 py-1')}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs">{item.description}</div>
                      {item.when ? (
                        <div className="truncate text-[11px] text-muted-foreground">{item.when}</div>
                      ) : null}
                    </div>
                    <kbd className="shrink-0 rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[11px] text-secondary-foreground">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
