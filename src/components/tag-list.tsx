import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import type { DragEndEvent } from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { X } from 'lucide-react'
import { forwardRef, useImperativeHandle, useRef } from 'react'

import { UNCATEGORIZED, UNCATEGORIZED_LABEL } from '@/lib/models'
import { cn } from '@/lib/utils'
import { useDataStore } from '@/store/data'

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
        'relative flex cursor-grab items-center justify-between gap-1 rounded-md py-1.5 pr-2 pl-2.5 transition-colors active:cursor-grabbing',
        selected
          ? 'bg-tag-selected text-tag-selected-foreground hover:brightness-110'
          : 'bg-tag-unselected text-tag-unselected-foreground hover:brightness-110',
        isDragging && 'z-10 opacity-70',
      )}
    >
      {selected ? (
        <span className="absolute top-1/2 left-0 h-3.5 w-0.5 -translate-y-1/2 rounded-r bg-[var(--tag-selected-accent)]" />
      ) : null}
      <span className="truncate text-xs font-bold">{text}</span>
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

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  useImperativeHandle(ref, () => ({
    scrollTagIntoView: (tagId: string) => {
      elements.current.get(tagId)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
        inline: 'center',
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
    <div className="material-panel h-full min-h-0 overflow-y-auto rounded-lg border border-border p-1">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={tagIds} strategy={verticalListSortingStrategy}>
          <div className="flex flex-col gap-1">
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
      </DndContext>
    </div>
  )
})
