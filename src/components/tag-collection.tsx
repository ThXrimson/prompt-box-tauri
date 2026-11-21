import { ChevronRight, Info, Plus, Trash2 } from 'lucide-react'
import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { Lightbox } from '@/components/lightbox'
import { PromptCard } from '@/components/prompt-card'
import { PromptDetail } from '@/components/prompt-detail'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { isCode } from '@/lib/errors'
import { getImageUrl } from '@/lib/image-url'
import { UNCATEGORIZED } from '@/lib/models'
import type { Prompt } from '@/lib/models'
import { matchTextPlus } from '@/lib/pinyin'
import { cn } from '@/lib/utils'
import { useDataStore } from '@/store/data'
import { confirm } from '@/store/dialog'

export interface TagCollectionHandle {
  scrollPromptIntoView: (text: string) => void
  selectPrompt: (promptId: string) => void
}

export const TagCollection = forwardRef<
  TagCollectionHandle,
  {
    tag: { id: string; text: string }
    usedPromptIds: string[]
    onAddToWorkspace: (prompt: Prompt) => void
  }
>(function TagCollection({ tag, usedPromptIds, onAddToWorkspace }, ref) {
  const prompts = useDataStore((state) => state.prompts)
  const examples = useDataStore((state) => state.examples)
  const images = useDataStore((state) => state.images)

  const [input, setInput] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [glowingId, setGlowingId] = useState<string | null>(null)
  const cardRefs = useRef(new Map<string, HTMLDivElement>())

  const tagPrompts = useMemo(() => {
    if (tag.id === UNCATEGORIZED) {
      return prompts.filter((prompt) => prompt.tagIds.length === 0)
    }
    return prompts.filter((prompt) => prompt.tagIds.includes(tag.id))
  }, [prompts, tag.id])

  const visible = useMemo(() => {
    const query = input.trim()
    return tagPrompts
      .filter((prompt) => {
        if (query.length === 0) {
          return true
        }
        return (
          matchTextPlus(prompt.text, query) ||
          (prompt.translation.length > 0 && matchTextPlus(prompt.translation, query))
        )
      })
      .toSorted((a, b) => {
        const aUsed = usedPromptIds.includes(a.id) ? 1 : 0
        const bUsed = usedPromptIds.includes(b.id) ? 1 : 0
        if (aUsed !== bUsed) {
          return bUsed - aUsed
        }
        if (a.rate !== b.rate) {
          return b.rate - a.rate
        }
        const byText = a.text.localeCompare(b.text)
        if (byText !== 0) {
          return byText
        }
        return b.updateTime - a.updateTime
      })
  }, [tagPrompts, input, usedPromptIds])

  const imageFileNames = useMemo(() => {
    const map = new Map<string, string>()
    for (const prompt of visible) {
      outer: for (const exampleId of prompt.exampleIds) {
        const example = examples.find((item) => item.id === exampleId)
        if (!example) {
          continue
        }
        for (const imageId of example.imageIds) {
          const image = images.find((item) => item.id === imageId)
          if (image) {
            map.set(prompt.id, image.fileName)
            break outer
          }
        }
      }
    }
    return map
  }, [visible, examples, images])

  useImperativeHandle(ref, () => ({
    scrollPromptIntoView: (text: string) => {
      setInput('')
      const element = cardRefs.current.get(text)
      if (!element) {
        return
      }
      element.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' })
      const prompt = prompts.find((item) => item.text === text)
      if (prompt) {
        setGlowingId(prompt.id)
        window.setTimeout(() => setGlowingId(null), 2000)
      }
    },
    selectPrompt: (promptId: string) => setSelectedId(promptId),
  }))

  const addOrFilter = async () => {
    const text = input.trim()
    if (text.length === 0) {
      return
    }
    if (tagPrompts.some((prompt) => prompt.text === text)) {
      return
    }
    if (tag.id !== UNCATEGORIZED) {
      const existing = useDataStore.getState().prompts.find((prompt) => prompt.text === text)
      if (existing) {
        try {
          await useDataStore.getState().prompt.update({
            id: existing.id,
            tagIds: [tag.id, ...existing.tagIds],
          })
          toast.success(`提示词已存在，并添加到标签: ${tag.text}`)
        } catch {
          toast.error('添加提示词时更新标签失败')
        }
        return
      }
    }
    try {
      const created = await useDataStore.getState().prompt.create({
        text,
        tagIds: tag.id === UNCATEGORIZED ? [] : [tag.id],
      })
      toast.success(`新增提示词并添加成功: ${created.text}`)
      setInput('')
    } catch (error) {
      toast.error(isCode(error, 'EXISTS') ? '提示词已存在' : '新增提示词并添加失败')
    }
  }

  const removeTag = async (promptId: string) => {
    const prompt = useDataStore.getState().prompts.find((item) => item.id === promptId)
    if (!prompt) {
      toast.error('提示词不存在')
      return
    }
    try {
      await useDataStore.getState().prompt.update({
        id: promptId,
        tagIds: prompt.tagIds.filter((id) => id !== tag.id),
      })
      toast.success('提示词移除成功')
    } catch {
      toast.error('提示词移除失败')
    }
  }

  const deletePrompt = async (promptId: string) => {
    const ok = await confirm({
      title: '确定删除此提示词？',
      confirmText: '删除',
      danger: true,
    })
    if (!ok) {
      return
    }
    setSelectedId(null)
    try {
      await useDataStore.getState().prompt.delete(promptId)
      toast.success('成功删除提示词')
    } catch {
      toast.error('删除提示词失败')
    }
  }

  return (
    <div
      className="flex h-full min-h-0 gap-2 rounded-lg border border-border bg-card p-2"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          setSelectedId(null)
        }
      }}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-1.5">
        <div className="flex items-center justify-between gap-1">
          <span className="truncate text-xs font-bold">{tag.text}</span>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button variant="ghost" size="icon-xs" aria-label="说明">
                  <Info />
                </Button>
              }
            />
            <TooltipContent>左键打开示例；右键打开图片</TooltipContent>
          </Tooltip>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="添加"
            className="rounded p-0.5 text-muted-foreground hover:text-foreground"
            onClick={() => void addOrFilter()}
          >
            <Plus className="size-3.5" />
          </button>
          <Input
            value={input}
            spellCheck={false}
            placeholder="添加或筛选"
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void addOrFilter()
              }
            }}
            className="h-7 text-xs"
          />
        </div>

        <div
          className="min-h-0 flex-1 overflow-y-auto pr-1"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedId(null)
            }
          }}
        >
          {visible.length === 0 ? (
            <EmptyState icon={Plus} title="暂无提示词" />
          ) : (
            <div className="grid gap-1.5 [grid-template-columns:repeat(auto-fit,minmax(190px,1fr))]">
              {visible.map((prompt) => (
                <div
                  key={prompt.id}
                  ref={(element) => {
                    if (element) {
                      cardRefs.current.set(prompt.text, element)
                    } else {
                      cardRefs.current.delete(prompt.text)
                    }
                  }}
                  className="min-w-0"
                >
                  <PromptCard
                    prompt={prompt}
                    selected={usedPromptIds.includes(prompt.id)}
                    imageFileName={imageFileNames.get(prompt.id)}
                    glowing={glowingId === prompt.id}
                    onAddToWorkspace={() => onAddToWorkspace(structuredClone(prompt))}
                    onRemove={() => void removeTag(prompt.id)}
                    onSelect={() => setSelectedId(prompt.id)}
                    onPreview={() => {
                      const fileName = imageFileNames.get(prompt.id)
                      if (fileName) {
                        setPreviewUrl(getImageUrl(fileName))
                      }
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {selectedId ? (
        <div className={cn('flex min-h-0 w-90 shrink-0 flex-col gap-2')}>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-border p-2">
            <PromptDetail promptId={selectedId} />
          </div>
          <div className="flex gap-1">
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={() => setSelectedId(null)}
            >
              <ChevronRight />
              收起
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="flex-3"
              onClick={() => void deletePrompt(selectedId)}
            >
              <Trash2 />
              删除
            </Button>
          </div>
        </div>
      ) : null}

      <Lightbox
        open={previewUrl !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewUrl(null)
          }
        }}
        srcs={previewUrl ? [previewUrl] : []}
        index={0}
      />
    </div>
  )
})
