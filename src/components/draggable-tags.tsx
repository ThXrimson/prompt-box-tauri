import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import type { DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ChevronDown, ChevronUp, RefreshCw } from 'lucide-react'
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { copyText } from '@/lib/clipboard'
import { errorMessage } from '@/lib/errors'
import { useEditorHistory } from '@/lib/history'
import { call } from '@/lib/invoke'
import {
  Bracket,
  PromptTagKind,
  addBrackets,
  addWeight,
  clearBrackets,
  clearWeight,
  isEolPromptTag,
  isGroupPromptTag,
  isLoraPromptTag,
  isLoraString,
  isMonoPromptTag,
  isSpecialPromptTag,
  promptTagToString,
  stringToEditor,
  stringToLoraPromptTag,
} from '@/lib/prompt-tag'
import type {
  GroupPromptTag,
  MonoPromptTag,
  PromptTag,
  SubTagPromptTag,
} from '@/lib/prompt-tag'
import { cn } from '@/lib/utils'
import { useDataStore } from '@/store/data'
import { prompt } from '@/store/dialog'

const Kind = {
  Default: 'default',
  BorderStart: 'border-start',
  BorderEnd: 'border-end',
  Group: 'group',
} as const
type Kind = (typeof Kind)[keyof typeof Kind]

interface Wrapper {
  promptTag: PromptTag
  kind: Kind
  key: string
}

export interface DraggableTagsHandle {
  collapseAll: () => void
  uncollapseAll: () => void
  undo: () => void
  redo: () => void
  commit: () => void
}

export interface DraggableTagsProps {
  editor: PromptTag[]
  onChange: (next: PromptTag[]) => void
  searchText: string
  onSelectPrompt: (promptId: string) => void
  onHistoryChange?: (state: { canUndo: boolean; canRedo: boolean }) => void
}

function flatten(editor: PromptTag[], expanded: string[]): Wrapper[] {
  const out: Wrapper[] = []
  for (const item of editor) {
    if (isGroupPromptTag(item)) {
      if (!expanded.includes(item.id)) {
        out.push({ promptTag: item, kind: Kind.Group, key: `${item.id}:group` })
        continue
      }
      out.push({ promptTag: item, kind: Kind.BorderStart, key: `${item.id}:start` })
      for (const sub of item.subTags) {
        out.push({ promptTag: sub, kind: Kind.Default, key: `${sub.id}:default` })
      }
      out.push({ promptTag: item, kind: Kind.BorderEnd, key: `${item.id}:end` })
    } else {
      out.push({ promptTag: item, kind: Kind.Default, key: `${item.id}:default` })
    }
  }
  return out
}

function unflatten(items: Wrapper[]): PromptTag[] | null {
  const out: PromptTag[] = []
  let group: GroupPromptTag | null = null
  for (const item of items) {
    if (item.kind === Kind.BorderStart) {
      if (group !== null || !isGroupPromptTag(item.promptTag)) {
        return null
      }
      group = { ...item.promptTag, subTags: [] }
    } else if (item.kind === Kind.BorderEnd) {
      if (group === null) {
        return null
      }
      out.push(group)
      group = null
    } else if (group !== null) {
      if (item.kind === Kind.Group) {
        return null
      }
      if (!isMonoPromptTag(item.promptTag) && !isLoraPromptTag(item.promptTag)) {
        return null
      }
      group.subTags.push(item.promptTag)
    } else {
      out.push(item.promptTag)
    }
  }
  return group === null ? out : null
}

function highlight(text: string, query: string): ReactNode {
  const needle = query.trim()
  if (needle.length === 0) {
    return text
  }
  const haystack = text.toLowerCase()
  const lower = needle.toLowerCase()
  const parts: ReactNode[] = []
  let index = 0
  let guard = 0
  while (guard < 100) {
    guard++
    const found = haystack.indexOf(lower, index)
    if (found === -1) {
      parts.push(text.slice(index))
      break
    }
    if (found > index) {
      parts.push(text.slice(index, found))
    }
    parts.push(<mark key={`${found}-${guard}`}>{text.slice(found, found + needle.length)}</mark>)
    index = found + needle.length
  }
  return parts
}

function colorClass(item: Wrapper, collected: boolean): string {
  const tag = item.promptTag
  if (tag.disabled) {
    return 'bg-tag-disabled text-tag-disabled-foreground line-through'
  }
  if (item.kind === Kind.BorderStart || item.kind === Kind.Group) {
    return 'bg-tag-group text-tag-group-foreground'
  }
  if (item.kind === Kind.BorderEnd || isEolPromptTag(tag)) {
    return 'bg-tag-eol text-tag-eol-foreground'
  }
  if (isSpecialPromptTag(tag)) {
    return 'bg-tag-special text-tag-special-foreground'
  }
  if (!collected) {
    return 'bg-tag-new text-tag-new-foreground'
  }
  return 'bg-tag-unselected text-tag-unselected-foreground'
}

function tagText(item: Wrapper): string {
  if (isEolPromptTag(item.promptTag)) {
    return 'EOL'
  }
  if (item.kind === Kind.BorderStart) {
    return `▶ ${item.promptTag.text}`
  }
  if (item.kind === Kind.BorderEnd) {
    return `◀ ${item.promptTag.text}`
  }
  if (item.kind === Kind.Group) {
    return `⣿ ${item.promptTag.text}`
  }
  return promptTagToString(item.promptTag, true, true, true)
}

function SortableTag({
  item,
  searchText,
  collected,
  menuOpen,
  menuEnabled,
  dragging,
  onMenuOpenChange,
  onClick,
  onDoubleClick,
  onContextMenu,
  onMiddleClick,
  children,
}: {
  item: Wrapper
  searchText: string
  collected: boolean
  menuOpen: boolean
  menuEnabled: boolean
  dragging: boolean
  onMenuOpenChange: (open: boolean) => void
  onClick: () => void
  onDoubleClick: () => void
  onContextMenu: () => void
  onMiddleClick: () => void
  children: ReactNode
}) {
  const sortable = useSortable({ id: item.key })
  const draggable = item.kind !== Kind.BorderStart && item.kind !== Kind.BorderEnd
  const hoverTimer = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (hoverTimer.current !== null) {
        window.clearTimeout(hoverTimer.current)
      }
    }
  }, [])

  const scheduleOpen = () => {
    if (dragging || hoverTimer.current !== null) {
      return
    }
    hoverTimer.current = window.setTimeout(() => {
      hoverTimer.current = null
      onMenuOpenChange(true)
    }, 150)
  }

  const cancelOpen = () => {
    if (hoverTimer.current !== null) {
      window.clearTimeout(hoverTimer.current)
      hoverTimer.current = null
    }
    onMenuOpenChange(false)
  }

  const style = {
    transform: CSS.Transform.toString(sortable.transform),
    transition: sortable.transition,
  }

  const tagButton = (
    <button
      type="button"
      {...(draggable ? sortable.attributes : {})}
      {...(draggable ? sortable.listeners : {})}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={(event) => {
        event.preventDefault()
        onContextMenu()
      }}
      onMouseDown={(event) => {
        if (event.button === 1) {
          event.preventDefault()
          event.stopPropagation()
          onMiddleClick()
        }
      }}
      className={cn(
        'inline-flex max-w-full cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-bold transition-colors',
        colorClass(item, collected),
        draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
      )}
    >
      <span className="truncate">
        {item.kind === Kind.Default && !isEolPromptTag(item.promptTag)
          ? highlight(tagText(item), searchText)
          : tagText(item)}
      </span>
    </button>
  )

  return (
    <div
      ref={sortable.setNodeRef}
      style={style}
      className={cn('my-[-0.5px]', sortable.isDragging && 'z-10 opacity-60')}
      onMouseEnter={menuEnabled ? scheduleOpen : undefined}
      onMouseLeave={menuEnabled ? cancelOpen : undefined}
    >
      {menuEnabled ? (
        <DropdownMenu open={menuOpen} onOpenChange={onMenuOpenChange}>
          <DropdownMenuTrigger render={tagButton} />
          <DropdownMenuContent
            side="top"
            align="start"
            className="min-w-36"
            onMouseEnter={() => onMenuOpenChange(true)}
            onMouseLeave={() => onMenuOpenChange(false)}
          >
            {children}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        tagButton
      )}
    </div>
  )
}

export const DraggableTags = forwardRef<DraggableTagsHandle, DraggableTagsProps>(
  function DraggableTags({ editor, onChange, searchText, onSelectPrompt, onHistoryChange }, ref) {
    const prompts = useDataStore((state) => state.prompts)

    const [expanded, setExpanded] = useState<string[]>([])
    const [openKey, setOpenKey] = useState<string | null>(null)
    const [dragging, setDragging] = useState(false)
    const [translatingId, setTranslatingId] = useState<string | null>(null)
    const clickTimer = useRef<number | null>(null)
    const history = useEditorHistory(editor)

    const promptTexts = useMemo(() => new Set(prompts.map((item) => item.text)), [prompts])
    const flat = useMemo(() => flatten(editor, expanded), [editor, expanded])

    const sensors = useSensors(
      useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
      useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    )

    useEffect(() => {
      onHistoryChange?.({ canUndo: history.canUndo, canRedo: history.canRedo })
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [history.canUndo, history.canRedo, onHistoryChange])

    useEffect(() => {
      return () => {
        if (clickTimer.current !== null) {
          window.clearTimeout(clickTimer.current)
        }
      }
    }, [])

    useImperativeHandle(
      ref,
      () => ({
        collapseAll: () => setExpanded([]),
        uncollapseAll: () =>
          setExpanded(editor.filter((item) => isGroupPromptTag(item)).map((item) => item.id)),
        undo: () => {
          const previous = history.undo()
          if (previous) {
            onChange(previous)
          }
        },
        redo: () => {
          const next = history.redo()
          if (next) {
            onChange(next)
          }
        },
        commit: () => history.commit(),
      }),
      [editor, history, onChange],
    )

    const apply = (next: PromptTag[]) => {
      history.commit()
      onChange(next)
    }

    const isCollected = (tag: PromptTag): boolean =>
      (isMonoPromptTag(tag) || isLoraPromptTag(tag)) && promptTexts.has(tag.text)

    const selectPrompt = (tag: PromptTag) => {
      const text =
        isMonoPromptTag(tag) || isLoraPromptTag(tag) || isSpecialPromptTag(tag) ? tag.text : ''
      const id = prompts.find((item) => item.text === text)?.id
      if (id) {
        onSelectPrompt(id)
      } else {
        toast.warning('提示词不存在')
      }
    }

    const replaceTag = (next: PromptTag) => {
      const draft = structuredClone(editor) as PromptTag[]
      outer: for (const tag of draft) {
        if (tag.id === next.id) {
          const index = draft.indexOf(tag)
          draft[index] = next
          break
        }
        if (isGroupPromptTag(tag)) {
          for (let index = 0; index < tag.subTags.length; index++) {
            if (tag.subTags[index].id === next.id) {
              tag.subTags[index] = next as SubTagPromptTag
              break outer
            }
          }
        }
      }
      apply(draft)
    }

    const replaceContent = (tagId: string, input: string) => {
      const draft = structuredClone(editor) as PromptTag[]
      outer: for (let i = 0; i < draft.length; i++) {
        const tag = draft[i]
        if (tag.id === tagId) {
          if (isGroupPromptTag(tag)) {
            tag.text = input
          } else if (isLoraString(input)) {
            const parsed = stringToLoraPromptTag(input)
            if (parsed) {
              draft[i] = parsed
            }
          } else {
            draft.splice(i, 1, ...stringToEditor(input))
          }
          break
        }
        if (isGroupPromptTag(tag)) {
          for (let j = 0; j < tag.subTags.length; j++) {
            if (tag.subTags[j].id !== tagId) {
              continue
            }
            if (isLoraString(input)) {
              const parsed = stringToLoraPromptTag(input)
              if (parsed) {
                tag.subTags[j] = parsed
              }
            } else {
              const parsed = stringToEditor(input).filter(
                (item) => isMonoPromptTag(item) || isLoraPromptTag(item),
              ) as SubTagPromptTag[]
              tag.subTags.splice(j, 1, ...parsed)
            }
            break outer
          }
        }
      }
      apply(draft)
    }

    const removeTag = (tagId: string) => {
      const draft = structuredClone(editor) as PromptTag[]
      outer: for (let i = 0; i < draft.length; i++) {
        const tag = draft[i]
        if (tag.id === tagId) {
          draft.splice(i, 1)
          break
        }
        if (isGroupPromptTag(tag)) {
          for (let j = 0; j < tag.subTags.length; j++) {
            if (tag.subTags[j].id === tagId) {
              tag.subTags.splice(j, 1)
              break outer
            }
          }
        }
      }
      apply(draft)
    }

    const toggleDisable = (tag: PromptTag) => {
      const next = structuredClone(tag) as PromptTag
      next.disabled = !next.disabled
      if (isGroupPromptTag(next)) {
        for (const sub of next.subTags) {
          sub.disabled = next.disabled
        }
      }
      replaceTag(next)
    }

    const toggleCollapse = (tag: PromptTag) => {
      if (!isGroupPromptTag(tag)) {
        return
      }
      setExpanded((value) =>
        value.includes(tag.id) ? value.filter((id) => id !== tag.id) : [...value, tag.id],
      )
    }

    const editTag = async (tag: PromptTag) => {
      const defaultValue = isGroupPromptTag(tag)
        ? tag.text
        : promptTagToString(tag, true, true, true)
      const value = await prompt({
        title: '编辑标签',
        description: '请输入新内容',
        defaultValue,
      })
      if (value) {
        replaceContent(tag.id, value)
      }
    }

    const createGroup = (tag: PromptTag) => {
      if (!isMonoPromptTag(tag) && !isLoraPromptTag(tag)) {
        return
      }
      if (editor.some((item) => isGroupPromptTag(item) && item.subTags.some((sub) => sub.id === tag.id))) {
        return
      }
      const index = editor.findIndex((item) => item.id === tag.id)
      if (index === -1) {
        return
      }
      const group: GroupPromptTag = {
        id: crypto.randomUUID(),
        kind: PromptTagKind.Group,
        text: 'new group',
        disabled: false,
        subTags: [tag],
      }
      const draft = structuredClone(editor) as PromptTag[]
      draft.splice(index, 1, group)
      setExpanded((value) => [...value, group.id])
      apply(draft)
    }

    const disgroup = (tag: PromptTag) => {
      if (!isGroupPromptTag(tag) || tag.subTags.length === 0) {
        return
      }
      const index = editor.findIndex((item) => item.id === tag.id)
      if (index === -1) {
        return
      }
      const draft = structuredClone(editor) as PromptTag[]
      draft.splice(index, 1, ...tag.subTags)
      apply(draft)
    }

    const canAddWeight = (tag: PromptTag) => !isEolPromptTag(tag) && !isSpecialPromptTag(tag)

    const adjustWeight = (tag: PromptTag, delta: number) => {
      if (!canAddWeight(tag)) {
        return
      }
      replaceTag(addWeight(tag, delta))
    }

    const resetWeight = (tag: PromptTag) => {
      if (!canAddWeight(tag)) {
        return
      }
      replaceTag(clearWeight(tag))
    }

    const addBracket = (tag: PromptTag, bracket: Bracket) => {
      if (!isMonoPromptTag(tag)) {
        return
      }
      replaceTag(addBrackets(tag, bracket))
    }

    const resetBrackets = (tag: PromptTag) => {
      if (!isMonoPromptTag(tag)) {
        return
      }
      replaceTag(clearBrackets(tag))
    }

    const translate = async (tag: MonoPromptTag) => {
      setTranslatingId(tag.id)
      try {
        let translation = ''
        const linked = prompts.find((item) => item.text === tag.text)
        if (linked) {
          translation = linked.translation
        }
        if (translation.length === 0) {
          translation = await call<string>('translate_by_deeplx', { text: tag.text })
        }
        replaceTag({ ...tag, translation })
      } catch (error) {
        toast.error(errorMessage(error) || '翻译失败')
      } finally {
        setTranslatingId(null)
      }
    }

    const collectPrompt = async (tag: PromptTag) => {
      if (!(isMonoPromptTag(tag) || isLoraPromptTag(tag)) || isCollected(tag)) {
        toast.warning('不能添加已收藏或该类型的提示词')
        return
      }
      if (promptTexts.has(tag.text)) {
        toast.warning('提示词已存在')
        return
      }
      try {
        await useDataStore.getState().prompt.create({
          text: tag.text,
          kind: isLoraPromptTag(tag) ? 'lora' : 'normal',
        })
      } catch (error) {
        toast.error(errorMessage(error) || '添加提示词失败')
      }
    }

    const handleClick = (tag: PromptTag) => {
      if (dragging) {
        return
      }
      if (clickTimer.current !== null) {
        window.clearTimeout(clickTimer.current)
      }
      clickTimer.current = window.setTimeout(() => {
        clickTimer.current = null
        if (isGroupPromptTag(tag)) {
          toggleCollapse(tag)
        } else if (!isEolPromptTag(tag) && !isSpecialPromptTag(tag)) {
          void editTag(tag)
        }
      }, 250)
    }

    const handleDoubleClick = (tag: PromptTag) => {
      if (clickTimer.current !== null) {
        window.clearTimeout(clickTimer.current)
        clickTimer.current = null
      }
      toggleDisable(tag)
    }

    const handleDragEnd = (event: DragEndEvent) => {
      setDragging(false)
      const { active, over } = event
      if (!over || active.id === over.id) {
        return
      }
      const from = flat.findIndex((item) => item.key === active.id)
      const to = flat.findIndex((item) => item.key === over.id)
      if (from === -1 || to === -1) {
        return
      }
      const rebuilt = unflatten(arrayMove(flat, from, to))
      if (rebuilt) {
        apply(rebuilt)
      }
    }

    return (
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={() => setDragging(true)}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setDragging(false)}
      >
        <SortableContext items={flat.map((item) => item.key)} strategy={rectSortingStrategy}>
          <div className="flex min-h-8 flex-wrap content-start gap-x-1 gap-y-0.5 p-1">
            {editor.length === 0 ? (
              <span className="px-1 py-0.5 text-[11px] text-muted-foreground">
                单击下方搜索框添加提示词
              </span>
            ) : null}
            {flat.map((item) => {
              const tag = item.promptTag
              const collected = isCollected(tag)
              const canWeight = canAddWeight(tag)
              const isGroup = isGroupPromptTag(tag)
              const isBordered =
                item.kind === Kind.Group ||
                item.kind === Kind.BorderStart ||
                item.kind === Kind.BorderEnd
              const isEditable = !isEolPromptTag(tag) && !isSpecialPromptTag(tag)
              const menuEnabled =
                isEditable ||
                isGroup ||
                ((isMonoPromptTag(tag) || isLoraPromptTag(tag)) && !isBordered) ||
                isBordered ||
                collected ||
                canWeight ||
                isMonoPromptTag(tag)
              return (
                <SortableTag
                  key={item.key}
                  item={item}
                  searchText={searchText}
                  collected={collected}
                  menuOpen={openKey === item.key}
                  menuEnabled={menuEnabled}
                  dragging={dragging}
                  onMenuOpenChange={(open) => setOpenKey(open ? item.key : null)}
                  onClick={() => handleClick(tag)}
                  onDoubleClick={() => handleDoubleClick(tag)}
                  onContextMenu={() =>
                    void copyText(promptTagToString(tag, true, true, true, true, false))
                  }
                  onMiddleClick={() => removeTag(tag.id)}
                >
                  {!isEolPromptTag(tag) && !isSpecialPromptTag(tag) ? (
                    <DropdownMenuItem onClick={() => void editTag(tag)}>编辑</DropdownMenuItem>
                  ) : null}
                  {isGroup ? (
                    <DropdownMenuItem onClick={() => toggleCollapse(tag)}>
                      {expanded.includes(tag.id) ? '折叠' : '展开'}
                    </DropdownMenuItem>
                  ) : null}
                  {(isMonoPromptTag(tag) || isLoraPromptTag(tag)) && !isBordered ? (
                    <DropdownMenuItem onClick={() => createGroup(tag)}>建组</DropdownMenuItem>
                  ) : null}
                  {isBordered ? (
                    <DropdownMenuItem onClick={() => disgroup(tag)}>解组</DropdownMenuItem>
                  ) : null}
                  {(isMonoPromptTag(tag) || isLoraPromptTag(tag)) && !collected ? (
                    <DropdownMenuItem onClick={() => void collectPrompt(tag)}>收藏</DropdownMenuItem>
                  ) : null}
                  {collected ? (
                    <DropdownMenuItem onClick={() => selectPrompt(tag)}>详情</DropdownMenuItem>
                  ) : null}
                  {canWeight ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => adjustWeight(tag, 0.1)}>
                        <ChevronUp className="size-3.5" />
                        <span className="text-xs">加重</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => resetWeight(tag)}>
                        <RefreshCw className="size-3.5" />
                        <span className="text-xs">重置</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => adjustWeight(tag, -0.1)}>
                        <ChevronDown className="size-3.5" />
                        <span className="text-xs">减轻</span>
                      </DropdownMenuItem>
                    </>
                  ) : null}
                  {isMonoPromptTag(tag) ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => addBracket(tag, Bracket.Round)}>
                        <span className="font-mono text-sm">()</span>
                        <span className="text-xs">圆括号</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => resetBrackets(tag)}>
                        <RefreshCw className="size-3.5" />
                        <span className="text-xs">重置</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => addBracket(tag, Bracket.Square)}>
                        <span className="font-mono text-sm">[]</span>
                        <span className="text-xs">方括号</span>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      {tag.translation.length === 0 ? (
                        <DropdownMenuItem
                          disabled={translatingId === tag.id}
                          onClick={() => void translate(tag)}
                        >
                          {translatingId === tag.id ? '翻译中...' : '翻译'}
                        </DropdownMenuItem>
                      ) : (
                        <div className="px-2 py-1 text-center text-xs text-muted-foreground italic">
                          {tag.translation}
                        </div>
                      )}
                    </>
                  ) : null}
                </SortableTag>
              )
            })}
          </div>
        </SortableContext>
      </DndContext>
    )
  },
)
