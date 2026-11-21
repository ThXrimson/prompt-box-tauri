import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { isCode } from '@/lib/errors'
import { UNCATEGORIZED, UNCATEGORIZED_LABEL } from '@/lib/models'
import { useDataStore } from '@/store/data'
import { confirm } from '@/store/dialog'

interface Row {
  id: string
  text: string
  count: number
}

export function TagEditor() {
  const tags = useDataStore((state) => state.tags)
  const prompts = useDataStore((state) => state.prompts)

  const [newTag, setNewTag] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingText, setEditingText] = useState('')
  const [countAsc, setCountAsc] = useState(false)

  const rows = useMemo<Row[]>(() => {
    const counter = new Map<string, number>()
    for (const tag of tags) {
      counter.set(tag.id, 0)
    }
    for (const prompt of prompts) {
      if (prompt.tagIds.length === 0) {
        counter.set(UNCATEGORIZED, (counter.get(UNCATEGORIZED) ?? 0) + 1)
        continue
      }
      for (const id of prompt.tagIds) {
        counter.set(id, (counter.get(id) ?? 0) + 1)
      }
    }
    const list: Row[] = []
    for (const [id, count] of counter) {
      if (id === UNCATEGORIZED) {
        list.push({ id, text: UNCATEGORIZED_LABEL, count })
        continue
      }
      const tag = tags.find((item) => item.id === id)
      if (tag) {
        list.push({ id, text: tag.text, count })
      }
    }
    return list.sort((a, b) => (countAsc ? a.count - b.count : b.count - a.count))
  }, [tags, prompts, countAsc])

  const createTag = async () => {
    const text = newTag.trim()
    if (text.length === 0) {
      toast.warning('标签名称不能为空')
      return
    }
    if (tags.some((tag) => tag.text === text)) {
      toast.warning('标签已存在')
      setNewTag('')
      return
    }
    try {
      await useDataStore.getState().tag.create(text)
      setNewTag('')
      toast.success('标签已添加')
    } catch (error) {
      toast.error(isCode(error, 'EXISTS') ? '标签已存在' : '添加标签失败')
    }
  }

  const startEdit = (row: Row) => {
    if (row.id === UNCATEGORIZED) {
      return
    }
    setEditingId(row.id)
    setEditingText(row.text)
  }

  const commitEdit = async () => {
    if (!editingId) {
      return
    }
    const text = editingText.trim()
    if (text.length === 0) {
      toast.warning('标签名称不能为空')
      setEditingId(null)
      return
    }
    try {
      await useDataStore.getState().tag.update({ id: editingId, text })
      toast.success('标签更新成功')
      setEditingId(null)
    } catch (error) {
      if (isCode(error, 'EXISTS')) {
        toast.warning('标签已存在')
      } else {
        toast.error('更新标签失败')
      }
    }
  }

  const deleteTag = async (row: Row) => {
    if (row.id === UNCATEGORIZED) {
      return
    }
    const ok = await confirm({
      title: `删除标签「${row.text}」？`,
      description: '提示词与工作区中的引用会一并移除',
      confirmText: '删除',
      danger: true,
    })
    if (!ok) {
      return
    }
    try {
      await useDataStore.getState().tag.delete(row.id)
      toast.success('Tag 删除成功')
    } catch {
      toast.error('Tag 删除失败')
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-1.5">
        <Input
          value={newTag}
          placeholder="输入标签名称"
          onChange={(event) => setNewTag(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              void createTag()
            }
          }}
          className="h-7 text-xs"
        />
        <Button size="sm" onClick={() => void createTag()}>
          <Plus />
          添加标签
        </Button>
      </div>

      <div className="h-[50vh] overflow-y-auto rounded-md border border-border">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-card">
            <TableRow>
              <TableHead>标签</TableHead>
              <TableHead>
                <button
                  type="button"
                  className="inline-flex items-center gap-0.5"
                  onClick={() => setCountAsc((value) => !value)}
                >
                  提示词数
                  {countAsc ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}
                </button>
              </TableHead>
              <TableHead className="w-20 text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const isVirtual = row.id === UNCATEGORIZED
              return (
                <TableRow key={row.id}>
                  <TableCell className="py-1">
                    {editingId === row.id ? (
                      <Input
                        autoFocus
                        value={editingText}
                        onChange={(event) => setEditingText(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            void commitEdit()
                          } else if (event.key === 'Escape') {
                            setEditingId(null)
                          }
                        }}
                        onBlur={() => void commitEdit()}
                        className="h-6 text-xs"
                      />
                    ) : (
                      <span className={isVirtual ? 'text-muted-foreground' : undefined}>
                        {row.text}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="py-1 text-xs text-muted-foreground">{row.count}</TableCell>
                  <TableCell className="py-1">
                    <div className="flex justify-end gap-0.5">
                      {editingId === row.id ? (
                        <>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            aria-label="保存"
                            onClick={() => void commitEdit()}
                          >
                            <Check />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            aria-label="取消"
                            onClick={() => setEditingId(null)}
                          >
                            <X />
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            aria-label="编辑"
                            disabled={isVirtual}
                            onClick={() => startEdit(row)}
                          >
                            <Pencil />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            aria-label="删除"
                            disabled={isVirtual}
                            onClick={() => void deleteTag(row)}
                          >
                            <Trash2 />
                          </Button>
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
