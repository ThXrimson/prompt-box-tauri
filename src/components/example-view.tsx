import { Copy, ImageOff, Images, Trash2, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { Gallery } from '@/components/gallery'
import { Lightbox } from '@/components/lightbox'
import { MultiSelect } from '@/components/multi-select'
import { Segmented } from '@/components/segmented'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { copyText } from '@/lib/clipboard'
import { getImageUrl, getThumbnailUrl } from '@/lib/image-url'
import type { UpdatePrompt } from '@/lib/models'
import { cn } from '@/lib/utils'
import { useDataStore } from '@/store/data'
import { confirm } from '@/store/dialog'

const TABS = [
  { label: '正面', value: 'positive' },
  { label: '负面', value: 'negative' },
  { label: '额外', value: 'extra' },
] as const

type TabField = (typeof TABS)[number]['value']

export function ExampleView({
  exampleId,
  promptId,
  modelId,
  className,
}: {
  exampleId: string
  promptId?: string
  modelId?: string
  className?: string
}) {
  const navigate = useNavigate()
  const example = useDataStore((state) => state.examples.find((item) => item.id === exampleId))
  const images = useDataStore((state) => state.images)
  const prompts = useDataStore((state) => state.prompts)

  const [tab, setTab] = useState<TabField>('positive')
  const [draft, setDraft] = useState('')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [galleryOpen, setGalleryOpen] = useState(false)

  const currentText = example ? example[tab] : ''

  useEffect(() => {
    setDraft(currentText)
  }, [currentText, tab, exampleId])

  useEffect(() => {
    if (!example) {
      toast.error('示例不存在或已被删除')
      navigate('/examples')
    }
  }, [example, navigate])

  const cover = useMemo(() => {
    const firstId = example?.imageIds[0]
    if (!firstId) {
      return undefined
    }
    return images.find((item) => item.id === firstId)
  }, [example?.imageIds, images])
  const coverUrl = cover ? getThumbnailUrl(cover.fileName, 320) : undefined
  const fullCoverUrl = cover ? getImageUrl(cover.fileName) : undefined

  const linkedPromptIds = useMemo(
    () => prompts.filter((prompt) => prompt.exampleIds.includes(exampleId)).map((p) => p.id),
    [prompts, exampleId],
  )

  const promptOptions = useMemo(
    () => prompts.map((prompt) => ({ value: prompt.id, label: prompt.text })),
    [prompts],
  )

  if (!example) {
    return null
  }

  const commitText = async () => {
    if (draft === example[tab]) {
      return
    }
    try {
      await useDataStore.getState().example.update({ id: exampleId, [tab]: draft })
    } catch {
      toast.error('更新示例失败')
      setDraft(example[tab])
    }
  }

  const copyCurrent = async () => {
    if (currentText.trim().length === 0) {
      toast.warning('示例文本为空')
      return
    }
    await copyText(currentText)
  }

  const removeFromPrompt = async () => {
    if (!promptId) {
      return
    }
    const ok = await confirm({
      title: '从提示词中移除示例？',
      description: '示例本身会保留在示例库中',
      confirmText: '移除',
    })
    if (!ok) {
      return
    }
    const prompt = useDataStore.getState().prompts.find((item) => item.id === promptId)
    if (!prompt) {
      toast.error('提示词不存在')
      return
    }
    try {
      await useDataStore.getState().prompt.update({
        id: promptId,
        exampleIds: prompt.exampleIds.filter((id) => id !== exampleId),
      })
      toast.success('从提示词中移除示例成功')
    } catch {
      toast.error('从提示词中移除示例失败')
    }
  }

  const removeFromModel = async () => {
    if (!modelId) {
      return
    }
    const ok = await confirm({
      title: '从模型中移除示例？',
      description: '示例本身会保留在示例库中',
      confirmText: '移除',
    })
    if (!ok) {
      return
    }
    const model = useDataStore.getState().models.find((item) => item.id === modelId)
    if (!model) {
      toast.error('模型不存在')
      return
    }
    try {
      await useDataStore.getState().model.update({
        id: modelId,
        exampleIds: model.exampleIds.filter((id) => id !== exampleId),
      })
      toast.success('从模型中移除示例成功')
    } catch {
      toast.error('从模型中移除示例失败')
    }
  }

  const deleteExample = async () => {
    const ok = await confirm({
      title: '删除此示例？',
      description: '关联的图片文件也会被删除',
      confirmText: '删除',
      danger: true,
    })
    if (!ok) {
      return
    }
    try {
      await useDataStore.getState().example.delete(exampleId)
      toast.success('删除示例成功')
    } catch {
      toast.error('删除示例失败')
    }
  }

  const updatePrompts = async (nextIds: string[]) => {
    const state = useDataStore.getState()
    const candidates: UpdatePrompt[] = []
    const added = nextIds.filter((id) => !linkedPromptIds.includes(id))
    const removed = linkedPromptIds.filter((id) => !nextIds.includes(id))
    for (const id of removed) {
      const prompt = state.prompts.find((item) => item.id === id)
      if (prompt) {
        candidates.push({
          id,
          exampleIds: prompt.exampleIds.filter((item) => item !== exampleId),
        })
      }
    }
    for (const id of added) {
      const prompt = state.prompts.find((item) => item.id === id)
      if (prompt && !prompt.exampleIds.includes(exampleId)) {
        candidates.push({ id, exampleIds: [...prompt.exampleIds, exampleId] })
      }
    }
    if (candidates.length === 0) {
      return
    }
    try {
      await state.prompt.updateMany(candidates)
      toast.success('更新示例提示词成功')
    } catch {
      toast.error('更新示例提示词失败')
    }
  }

  return (
    <div className={cn('flex gap-3', className)}>
      <div className="shrink-0">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            onClick={() => setPreviewOpen(true)}
            onContextMenu={(event) => {
              event.preventDefault()
              setGalleryOpen(true)
            }}
            className="size-40 cursor-pointer rounded-md border border-border object-cover"
          />
        ) : (
          <div
            onContextMenu={(event) => {
              event.preventDefault()
              setGalleryOpen(true)
            }}
            className="flex size-40 items-center justify-center rounded-md border border-border bg-secondary text-muted-foreground"
          >
            <ImageOff className="size-8 opacity-40" />
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-1">
          <Segmented options={[...TABS]} value={tab} onChange={setTab} />
          <Button variant="ghost" size="icon-xs" aria-label="复制" onClick={() => void copyCurrent()}>
            <Copy />
          </Button>
          {modelId ? (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="从模型中移除"
              onClick={() => void removeFromModel()}
            >
              <Undo2 />
            </Button>
          ) : promptId ? (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="从提示词中移除"
              onClick={() => void removeFromPrompt()}
            >
              <Undo2 />
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="删除示例"
            onClick={() => void deleteExample()}
          >
            <Trash2 />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="编辑图片"
            onClick={() => setGalleryOpen(true)}
          >
            <Images />
          </Button>
          {promptId || modelId ? null : (
            <MultiSelect
              className="ml-auto w-56"
              options={promptOptions}
              value={linkedPromptIds}
              onChange={(ids) => void updatePrompts(ids)}
              placeholder="此处更改示例所属提示词"
              searchPlaceholder="搜索提示词…"
            />
          )}
        </div>
        <textarea
          value={draft}
          spellCheck={false}
          placeholder="请输入示例文本"
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => void commitText()}
          className="min-h-24 w-full flex-1 resize-none rounded-md border border-input bg-card px-2 py-1.5 text-xs outline-none focus-visible:border-ring"
        />
      </div>

      <Lightbox
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        srcs={fullCoverUrl ? [fullCoverUrl] : []}
        index={0}
      />

      <Dialog open={galleryOpen} onOpenChange={setGalleryOpen}>
        <DialogContent className="flex h-[80vh] max-w-[80vw] flex-col sm:max-w-[80vw]">
          <DialogHeader>
            <DialogTitle>编辑图片</DialogTitle>
          </DialogHeader>
          <div className="min-h-0 flex-1">
            <Gallery exampleId={exampleId} />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
