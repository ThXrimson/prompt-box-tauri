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
  { id: 'context-menu', keys: 'Shift+F10 / 菜单键', description: '打开上下文菜单', category: '全局', when: '文本输入框、提示词卡片或画廊图片' },
  {
    id: 'editor-undo',
    keys: 'Ctrl+Z',
    description: '撤回',
    category: '编辑器',
    when: '工作区画布模式',
  },
  {
    id: 'editor-redo',
    keys: 'Ctrl+Y',
    description: '重做',
    category: '编辑器',
    when: '工作区画布模式',
  },
  {
    id: 'editor-copy-standard',
    keys: 'Ctrl+Shift+C',
    description: '复制标准 Prompt 文本（选中标签或组时仅复制选中项）',
    category: '编辑器',
    when: '工作区',
  },
  {
    id: 'editor-source-paste',
    keys: 'Ctrl+Shift+V',
    description: '粘贴并解析为源码',
    category: '编辑器',
    when: '工作区源码模式',
  },
  {
    id: 'editor-source-search',
    keys: 'Ctrl+F',
    description: '在源码中搜索',
    category: '编辑器',
    when: '工作区源码模式',
  },
  {
    id: 'tag-single-click',
    keys: '单击',
    description: '选中并打开检查器',
    category: '标签操作',
    when: '工作区编辑器',
  },
  {
    id: 'tag-multi-select',
    keys: 'Ctrl/Cmd+单击',
    description: '多选',
    category: '标签操作',
    when: '工作区编辑器',
  },
  {
    id: 'tag-double-click',
    keys: '双击',
    description: '原地编辑',
    category: '标签操作',
    when: '工作区编辑器',
  },
  {
    id: 'tag-drag',
    keys: '拖动',
    description: '排序 / 移入组',
    category: '标签操作',
    when: '工作区编辑器',
  },
  {
    id: 'tag-disable',
    keys: '空格',
    description: '启用 / 禁用选中项',
    category: '标签操作',
    when: '工作区编辑器',
  },
  {
    id: 'tag-delete',
    keys: 'D',
    description: '删除选中项',
    category: '标签操作',
    when: '工作区编辑器',
  },
  {
    id: 'tag-group',
    keys: 'G',
    description: '建组 / 解组',
    category: '标签操作',
    when: '工作区编辑器',
  },
  {
    id: 'tag-weight',
    keys: 'Q / E',
    description: '权重减 / 加 0.1',
    category: '标签操作',
    when: '工作区编辑器',
  },
  {
    id: 'tag-clear',
    keys: 'R',
    description: '清除括号 / LoRA 权重',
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
