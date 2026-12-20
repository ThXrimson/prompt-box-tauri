import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import type { DragEndEvent, Modifier } from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { X } from 'lucide-react'
import { forwardRef, useImperativeHandle, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { UNCATEGORIZED, UNCATEGORIZED_LABEL } from '@/lib/models'
import { cn } from '@/lib/utils'
import { useDataStore } from '@/store/data'

const restrictToList: Modifier = ({ transform, draggingNodeRect, scrollableAncestors, scrollableAncestorRects }) => {
  const container = scrollableAncestors[0]
  const rect = scrollableAncestorRects[0]
  if (!draggingNodeRect || !container || !rect) return { ...transform, x: 0 }
  const top = rect.top + container.clientTop
  const bottom = top + container.clientHeight
  return {
    ...transform,
    x: 0,
    y: Math.min(Math.max(transform.y, top - draggingNodeRect.top), bottom - draggingNodeRect.bottom),
  }
}
const LIST_MODIFIERS = [restrictToList]

export interface TagListHandle {
  scrollTagIntoView: (tagId: string) => void
}

function SortableRow({
  tagId,
  text,
  selected,
  onSelect,
  onClose,
  registerRef,
}: {
  tagId: string
  text: string
  selected: boolean
  onSelect: () => void
  onClose: () => void
  registerRef: (element: HTMLDivElement | null) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: tagId,
  })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div
      ref={(element) => {
        setNodeRef(element)
        registerRef(element)
      }}
      style={style}
      {...attributes}
      {...listeners}
      onClick={onSelect}
      className={cn(
        'relative flex min-w-0 touch-none cursor-grab items-center justify-between gap-1 rounded-md py-1.5 pr-2 pl-2.5 transition-colors active:cursor-grabbing',
        selected
          ? 'bg-tag-selected text-tag-selected-foreground hover:brightness-110'
          : 'bg-tag-unselected text-tag-unselected-foreground hover:brightness-110',
        isDragging && 'opacity-0',
      )}
    >
      {selected ? (
        <span className="absolute top-1/2 left-0 h-3.5 w-0.5 -translate-y-1/2 rounded-r bg-[var(--tag-selected-accent)]" />
      ) : null}
      <span className="min-w-0 truncate text-xs font-bold">{text}</span>
      <button
        type="button"
        aria-label="关闭标签"
        onClick={(event) => {
          event.stopPropagation()
          onClose()
        }}
        className="shrink-0 rounded-full p-0.5 opacity-60 transition-all hover:bg-foreground/10 hover:opacity-100"
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}

export const TagList = forwardRef<
  TagListHandle,
  {
    tagIds: string[]
    selectedId: string
    onSelect: (tagId: string) => void
    onClose: (tagId: string) => void
    onReorder: (tagIds: string[]) => void
  }
>(function TagList({ tagIds, selectedId, onSelect, onClose, onReorder }, ref) {
  const tags = useDataStore((state) => state.tags)
  const elements = useRef(new Map<string, HTMLDivElement>())
  const [draggingId, setDraggingId] = useState<string | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  useImperativeHandle(ref, () => ({
    scrollTagIntoView: (tagId: string) => {
      elements.current.get(tagId)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
        inline: 'nearest',
      })
    },
  }))

  const textOf = (tagId: string) => {
    if (tagId === UNCATEGORIZED) {
      return UNCATEGORIZED_LABEL
    }
    return tags.find((tag) => tag.id === tagId)?.text ?? 'undefined'
  }

  const handleDragEnd = (event: DragEndEvent) => {
    setDraggingId(null)
    const { active, over } = event
    if (!over || active.id === over.id) {
      return
    }
    const from = tagIds.indexOf(String(active.id))
    const to = tagIds.indexOf(String(over.id))
    if (from === -1 || to === -1) {
      return
    }
    onReorder(arrayMove(tagIds, from, to))
  }

  return (
    <div data-tag-list className="material-panel h-full min-h-0 min-w-0 overflow-x-hidden overflow-y-auto rounded-lg border border-border p-1">
      <DndContext sensors={sensors} modifiers={LIST_MODIFIERS} collisionDetection={closestCenter}
        onDragStart={({ active }) => setDraggingId(String(active.id))}
        onDragCancel={() => setDraggingId(null)} onDragEnd={handleDragEnd}>
        <SortableContext items={tagIds} strategy={verticalListSortingStrategy}>
          <div className="relative flex flex-col gap-1">
            {tagIds.map((tagId) => (
              <SortableRow
                key={tagId}
                tagId={tagId}
                text={textOf(tagId)}
                selected={selectedId === tagId}
                onSelect={() => onSelect(tagId)}
                onClose={() => onClose(tagId)}
                registerRef={(element) => {
                  if (element) {
                    elements.current.set(tagId, element)
                  } else {
                    elements.current.delete(tagId)
                  }
                }}
              />
            ))}
          </div>
        </SortableContext>
        {createPortal(
          <DragOverlay modifiers={LIST_MODIFIERS} dropAnimation={null} style={{ pointerEvents: 'none' }}>
            {draggingId ? (
              <div data-tag-list-overlay className={cn(
                'flex min-w-0 items-center justify-between gap-1 rounded-md py-1.5 pr-2 pl-2.5 opacity-90',
                selectedId === draggingId
                  ? 'bg-tag-selected text-tag-selected-foreground'
                  : 'bg-tag-unselected text-tag-unselected-foreground',
              )}>
                <span className="min-w-0 truncate text-xs font-bold">{textOf(draggingId)}</span>
                <span className="shrink-0 rounded-full p-0.5 opacity-60"><X className="size-3.5" /></span>
              </div>
            ) : null}
          </DragOverlay>, document.body,
        )}
      </DndContext>
    </div>
  )
})
