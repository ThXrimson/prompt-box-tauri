import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import type { DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, rectSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { save as saveDialog } from '@tauri-apps/plugin-dialog'
import { ImageOff, Plus, Save, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { useContextMenu } from '@/components/app-context-menu'
import { EmptyState } from '@/components/empty-state'
import { ImageSourceDialog } from '@/components/image-source-dialog'
import { Lightbox } from '@/components/lightbox'
import { Button } from '@/components/ui/button'
import { getImageUrl, getThumbnailUrl } from '@/lib/image-url'
import type { Image as ImageModel } from '@/lib/models'
import { cn } from '@/lib/utils'
import { useDataStore } from '@/store/data'
import { confirm } from '@/store/dialog'

function SortableImage({
  image,
  onPreview,
  onDelete,
  onSave,
}: {
  image: ImageModel
  onPreview: () => void
  onDelete: () => void
  onSave: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: image.id,
  })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }
  const menu = useContextMenu([
    { label: '预览图片', run: onPreview },
    { label: '保存图片', run: onSave },
    { label: '删除图片', separator: true, danger: true, run: onDelete },
  ], '图片操作')

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onContextMenu={menu.onContextMenu}
      onKeyDown={(event) => {
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) menu.onKeyDown(event)
        else listeners?.onKeyDown?.(event)
      }}
      className={cn(
        'group relative aspect-square overflow-hidden rounded-md border border-border bg-secondary',
        isDragging && 'z-10 opacity-80 shadow-lg',
      )}
    >
      <img
        src={getThumbnailUrl(image.fileName, 640)}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onClick={onPreview}
        className="size-full cursor-pointer object-cover"
      />
      <button
        type="button"
        aria-label="删除图片"
        onClick={(event) => {
          event.stopPropagation()
          onDelete()
        }}
        className="absolute top-1 right-1 rounded-full bg-card/85 p-1 text-muted-foreground opacity-0 shadow transition-opacity group-hover:opacity-100 hover:text-destructive"
      >
        <X className="size-3" />
      </button>
      <button
        type="button"
        aria-label="保存图片"
        onClick={(event) => {
          event.stopPropagation()
          onSave()
        }}
        className="absolute right-1 bottom-1 rounded-full bg-card/85 p-1 text-muted-foreground opacity-0 shadow transition-opacity group-hover:opacity-100 hover:text-foreground"
      >
        <Save className="size-3" />
      </button>
    </div>
  )
}

export function Gallery({ exampleId }: { exampleId: string }) {
  const example = useDataStore((state) => state.examples.find((item) => item.id === exampleId))
  const images = useDataStore((state) => state.images)
  const imageMap = useMemo(() => new Map(images.map((image) => [image.id, image])), [images])

  const ordered = useMemo(
    () =>
      (example?.imageIds ?? [])
        .map((id) => imageMap.get(id))
        .filter((image): image is ImageModel => image !== undefined),
    [example?.imageIds, imageMap],
  )

  const [order, setOrder] = useState<ImageModel[]>(ordered)
  useEffect(() => {
    setOrder(ordered)
  }, [ordered])

  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  const persistOrder = async (next: ImageModel[]) => {
    setOrder(next)
    try {
      await useDataStore.getState().example.update({
        id: exampleId,
        imageIds: next.map((image) => image.id),
      })
    } catch {
      toast.error('更新图片顺序失败')
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) {
      return
    }
    const from = order.findIndex((image) => image.id === active.id)
    const to = order.findIndex((image) => image.id === over.id)
    if (from === -1 || to === -1) {
      return
    }
    void persistOrder(arrayMove(order, from, to))
  }

  const deleteImage = async (imageId: string) => {
    const ok = await confirm({
      title: '删除图片？',
      description: '图片文件也会被删除',
      confirmText: '删除',
      danger: true,
    })
    if (!ok) {
      return
    }
    try {
      await useDataStore.getState().image.delete(imageId)
      toast.success('图片已删除')
    } catch {
      toast.error('删除图片失败，请稍后再试')
    }
  }

  const saveImage = async (image: ImageModel) => {
    const dest = await saveDialog({
      defaultPath: image.fileName,
      filters: [{ name: '图片', extensions: [image.fileName.split('.').pop() ?? 'png'] }],
    })
    if (!dest) {
      return
    }
    try {
      await useDataStore.getState().image.save(image.id, dest)
      toast.success('图片已保存')
    } catch {
      toast.error('图片保存失败')
    }
  }

  const appendImage = async (image: ImageModel) => {
    const current = useDataStore.getState().examples.find((item) => item.id === exampleId)
    if (!current) {
      toast.error('示例不存在')
      return
    }
    await useDataStore.getState().example.update({
      id: exampleId,
      imageIds: [...current.imageIds, image.id],
    })
  }

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {order.length === 0 && !busy ? (
          <EmptyState icon={ImageOff} title="暂无图片" description="点击右下角按钮添加图片" />
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext
              items={order.map((image) => image.id)}
              strategy={rectSortingStrategy}
            >
              <div className="grid grid-cols-3 gap-2">
                {order.map((image, index) => (
                  <SortableImage
                    key={image.id}
                    image={image}
                    onPreview={() => setLightboxIndex(index)}
                    onDelete={() => void deleteImage(image.id)}
                    onSave={() => void saveImage(image)}
                  />
                ))}
                {busy ? (
                  <div className="flex aspect-square animate-pulse items-center justify-center rounded-md border border-border bg-secondary text-[11px] text-muted-foreground">
                    处理中…
                  </div>
                ) : null}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>

      <Button
        size="icon"
        className="absolute right-2 bottom-2 rounded-md shadow"
        aria-label="添加图片"
        onClick={() => setAddOpen(true)}
      >
        <Plus />
      </Button>

      <ImageSourceDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        onConfirm={async (image) => {
          setBusy(true)
          try {
            await appendImage(image)
          } finally {
            setBusy(false)
          }
        }}
      />

      <Lightbox
        open={lightboxIndex !== null}
        onOpenChange={(open) => {
          if (!open) {
            setLightboxIndex(null)
          }
        }}
        srcs={order.map((image) => getImageUrl(image.fileName))}
        index={lightboxIndex ?? 0}
      />
    </div>
  )
}
