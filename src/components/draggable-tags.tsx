import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import type {
  DragEndEvent,
  DragMoveEvent,
  DragStartEvent,
  DraggableAttributes,
  DraggableSyntheticListeners,
} from '@dnd-kit/core'
import {
  ChevronRight,
  ExternalLink,
  Languages,
  Star,
} from 'lucide-react'
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'

import { Switch } from '@/components/ui/switch'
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
  isMonoPromptTag,
  isSpecialPromptTag,
  newId,
  promptTagToString,
  stringToEditor,
  weightIsDefault,
} from '@/lib/prompt-tag'
import type {
  GroupPromptTag,
  MonoPromptTag,
  PromptTag,
  SubTagPromptTag,
} from '@/lib/prompt-tag'
import { cn } from '@/lib/utils'
import { useDataStore } from '@/store/data'

export interface DraggableTagsHandle {
  collapseAll: () => void
  uncollapseAll: () => void
  undo: () => void
  redo: () => void
  commit: () => void
  apply: (next: PromptTag[]) => void
  appendStandardText: (text: string) => boolean
  getSelectedIds: () => string[]
}

export interface DraggableTagsProps {
  editor: PromptTag[]
  onChange: (next: PromptTag[]) => void
  searchText: string
  onSelectPrompt: (promptId: string) => void
  onHistoryChange?: (state: { canUndo: boolean; canRedo: boolean }) => void
  /** False while the source pane is visible; keeps the editor mounted for undo. */
  active?: boolean
}

type DropTarget =
  | { type: 'tag'; id: string; after: boolean; groupId: string | null }
  | { type: 'group'; id: string; after: boolean }
  | { type: 'group-body'; id: string }

function sameDropTarget(a: DropTarget | null, b: DropTarget | null): boolean {
  if (a === b) {
    return true
  }
  if (!a || !b || a.type !== b.type || a.id !== b.id) {
    return false
  }
  if (a.type === 'group-body' || b.type === 'group-body') {
    return true
  }
  if (a.type === 'tag' && b.type === 'tag') {
    return a.after === b.after && a.groupId === b.groupId
  }
  return a.after === b.after
}

function walkTags(editor: PromptTag[]): Array<{ tag: PromptTag; parent: GroupPromptTag | null }> {
  const out: Array<{ tag: PromptTag; parent: GroupPromptTag | null }> = []
  for (const tag of editor) {
    out.push({ tag, parent: null })
    if (isGroupPromptTag(tag)) {
      for (const sub of tag.subTags) {
        out.push({ tag: sub, parent: tag })
      }
    }
  }
  return out
}

function collectByIds(editor: PromptTag[], ids: string[]): PromptTag[] {
  const wanted = new Set(ids)
  return walkTags(editor)
    .filter((entry) => wanted.has(entry.tag.id))
    .map((entry) => entry.tag)
}

function findTag(editor: PromptTag[], id: string): PromptTag | null {
  for (const tag of editor) {
    if (tag.id === id) {
      return tag
    }
    if (isGroupPromptTag(tag)) {
      const sub = tag.subTags.find((item) => item.id === id)
      if (sub) {
        return sub
      }
    }
  }
  return null
}

function parentOf(editor: PromptTag[], id: string): GroupPromptTag | null {
  for (const tag of editor) {
    if (isGroupPromptTag(tag) && tag.subTags.some((sub) => sub.id === id)) {
      return tag
    }
  }
  return null
}

function topMostIds(editor: PromptTag[], ids: string[]): string[] {
  const wanted = new Set(ids)
  const out: string[] = []
  for (const tag of editor) {
    if (wanted.has(tag.id)) {
      out.push(tag.id)
    } else if (isGroupPromptTag(tag)) {
      for (const sub of tag.subTags) {
        if (wanted.has(sub.id)) {
          out.push(sub.id)
        }
      }
    }
  }
  return out
}

function collectWeightTags(tag: PromptTag, out: SubTagPromptTag[]): void {
  if (isGroupPromptTag(tag)) {
    for (const sub of tag.subTags) {
      if (isMonoPromptTag(sub) || isLoraPromptTag(sub)) {
        out.push(sub)
      }
    }
  } else if (isMonoPromptTag(tag) || isLoraPromptTag(tag)) {
    out.push(tag)
  }
}

function mapTagById(
  editor: PromptTag[],
  id: string,
  update: (tag: PromptTag) => PromptTag,
): PromptTag[] {
  return editor.map((tag) => {
    if (tag.id === id) {
      return update(tag)
    }
    if (isGroupPromptTag(tag)) {
      return {
        ...tag,
        subTags: tag.subTags.map((sub) =>
          sub.id === id ? (update(sub) as SubTagPromptTag) : sub,
        ),
      }
    }
    return tag
  })
}

function mapTagsByIds(
  editor: PromptTag[],
  ids: Set<string>,
  update: (tag: PromptTag) => PromptTag,
): PromptTag[] {
  return editor.map((tag) => {
    if (ids.has(tag.id)) {
      return update(tag)
    }
    if (isGroupPromptTag(tag)) {
      return {
        ...tag,
        subTags: tag.subTags.map((sub) =>
          ids.has(sub.id) ? (update(sub) as SubTagPromptTag) : sub,
        ),
      }
    }
    return tag
  })
}

function removeTagsByIds(editor: PromptTag[], ids: Set<string>): PromptTag[] {
  const out: PromptTag[] = []
  for (const tag of editor) {
    if (ids.has(tag.id)) {
      continue
    }
    if (isGroupPromptTag(tag)) {
      out.push({ ...tag, subTags: tag.subTags.filter((sub) => !ids.has(sub.id)) })
      continue
    }
    out.push(tag)
  }
  return out
}

interface TagContainer {
  list: PromptTag[]
  index: number
  parent: GroupPromptTag | null
}

function findContainer(editor: PromptTag[], id: string): TagContainer | null {
  for (let index = 0; index < editor.length; index += 1) {
    const tag = editor[index]
    if (tag.id === id) {
      return { list: editor, index, parent: null }
    }
    if (isGroupPromptTag(tag)) {
      for (let subIndex = 0; subIndex < tag.subTags.length; subIndex += 1) {
        if (tag.subTags[subIndex].id === id) {
          return { list: tag.subTags, index: subIndex, parent: tag }
        }
      }
    }
  }
  return null
}

function formatWeight(value: number): string {
  return String(Math.round(value * 100) / 100)
}

function parseWeightInput(raw: string): string | null {
  const parsed = Number.parseFloat(raw.replace(',', '.'))
  if (!Number.isFinite(parsed)) {
    return null
  }
  return formatWeight(parsed)
}

function setWeightOnTag(tag: PromptTag, value: string): PromptTag {
  if (isMonoPromptTag(tag)) {
    const brackets =
      tag.brackets.length === 0 && !weightIsDefault(value) ? [Bracket.Round] : tag.brackets
    return { ...tag, weight: value, brackets }
  }
  if (isLoraPromptTag(tag)) {
    return { ...tag, weight: value }
  }
  return tag
}

function popBracketOnTag(tag: PromptTag): PromptTag {
  if (!isMonoPromptTag(tag) || tag.brackets.length === 0) {
    return tag
  }
  const brackets = tag.brackets.slice(1)
  return {
    ...tag,
    brackets,
    weight: brackets.length === 0 && !weightIsDefault(tag.weight) ? '' : tag.weight,
  }
}

function makeGroup(subTags: SubTagPromptTag[]): GroupPromptTag {
  return {
    id: newId(),
    kind: PromptTagKind.Group,
    text: 'new group',
    disabled: false,
    collapsed: false,
    subTags,
  }
}

function moveRelativeIn(
  editor: PromptTag[],
  ids: string[],
  targetId: string,
  after: boolean,
): PromptTag[] | null {
  if (ids.length === 0 || ids.includes(targetId)) {
    return null
  }
  const moving = walkTags(editor)
    .filter((entry) => ids.includes(entry.tag.id))
    .map((entry) => entry.tag)
  if (moving.length === 0) {
    return null
  }
  const targetParent = parentOf(editor, targetId)
  if (targetParent && moving.some((tag) => isGroupPromptTag(tag))) {
    return null
  }
  for (const tag of moving) {
    if (isGroupPromptTag(tag) && tag.subTags.some((sub) => sub.id === targetId)) {
      return null
    }
  }
  const draft = removeTagsByIds(editor, new Set(ids))
  const target = findContainer(draft, targetId)
  if (!target) {
    return null
  }
  if (target.parent && moving.some((tag) => isGroupPromptTag(tag))) {
    return null
  }
  target.list.splice(target.index + (after ? 1 : 0), 0, ...moving)
  return draft
}

function appendToGroup(
  editor: PromptTag[],
  ids: string[],
  groupId: string,
): PromptTag[] | null {
  if (ids.length === 0 || ids.includes(groupId)) {
    return null
  }
  const moving = collectByIds(editor, ids)
  if (
    moving.length === 0 ||
    moving.some((tag) => !isMonoPromptTag(tag) && !isLoraPromptTag(tag))
  ) {
    return null
  }
  const draft = removeTagsByIds(editor, new Set(ids))
  const group = draft.find((tag) => tag.id === groupId)
  if (!group || !isGroupPromptTag(group)) {
    return null
  }
  group.subTags.push(...(moving as SubTagPromptTag[]))
  group.collapsed = false
  return draft
}

function appendTopLevel(editor: PromptTag[], ids: string[]): PromptTag[] | null {
  const moving = collectByIds(editor, ids)
  if (moving.length === 0) {
    return null
  }
  const draft = removeTagsByIds(editor, new Set(ids))
  draft.push(...moving)
  return draft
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
    guard += 1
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

function semanticLabel(tag: PromptTag, forcedDisabled: boolean): string {
  if (tag.disabled) {
    return '已禁用'
  }
  if (forcedDisabled) {
    return '组已禁用'
  }
  if (isGroupPromptTag(tag)) {
    return '分组'
  }
  if (isEolPromptTag(tag)) {
    return '换行'
  }
  if (isSpecialPromptTag(tag)) {
    return '特殊词'
  }
  if (isLoraPromptTag(tag)) {
    return 'LoRA'
  }
  return '普通标签'
}

function chipClass(tag: PromptTag, disabled: boolean, collected: boolean): string {
  if (disabled) {
    return 'bg-tag-disabled text-tag-disabled-foreground line-through'
  }
  if (isEolPromptTag(tag)) {
    return 'bg-tag-eol text-tag-eol-foreground'
  }
  if (isSpecialPromptTag(tag)) {
    return 'bg-tag-special text-tag-special-foreground'
  }
  return collected
    ? 'bg-tag-unselected text-tag-unselected-foreground'
    : 'bg-tag-new text-tag-new-foreground'
}

interface DragHandleProps {
  setNodeRef: (node: HTMLElement | null) => void
  attributes: DraggableAttributes
  listeners: DraggableSyntheticListeners
}

function DraggableItem({
  id,
  dragId,
  children,
}: {
  id: string
  dragId: string
  children: (props: DragHandleProps) => ReactNode
}) {
  const { setNodeRef, attributes, listeners } = useDraggable({
    id,
    data: { dragId },
  })
  return <>{children({ setNodeRef, attributes, listeners })}</>
}

function MiniButton({
  children,
  onClick,
  disabled,
  title,
  danger,
}: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
  title?: string
  danger?: boolean
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'h-6 rounded-md border border-border/80 bg-background/60 px-1.5 text-[11px] font-medium whitespace-nowrap transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40',
        danger && 'border-destructive/40 text-destructive hover:bg-destructive/10',
      )}
    >
      {children}
    </button>
  )
}

function InspectorRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-6 items-center gap-1.5">
      <span className="w-9 shrink-0 text-[10px] text-muted-foreground">{label}</span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">{children}</div>
    </div>
  )
}

export const DraggableTags = forwardRef<DraggableTagsHandle, DraggableTagsProps>(
  function DraggableTags(
    { editor, onChange, searchText, onSelectPrompt, onHistoryChange, active = true },
    ref,
  ) {
    const prompts = useDataStore((state) => state.prompts)
    const [selectedIds, setSelectedIds] = useState<string[]>([])
    const [inlineEdit, setInlineEdit] = useState<{ id: string; value: string } | null>(null)
    const [draggingIds, setDraggingIds] = useState<string[]>([])
    const [dropTarget, setDropTarget] = useState<DropTarget | null>(null)
    const [canvasDropping, setCanvasDropping] = useState(false)
    const [translatingId, setTranslatingId] = useState<string | null>(null)
    const [inspectorPos, setInspectorPos] = useState<{ left: number; top: number } | null>(null)
    const rootRef = useRef<HTMLDivElement | null>(null)
    const inspectorRef = useRef<HTMLDivElement | null>(null)
    const dragIdsRef = useRef<string[]>([])
    const dropTargetRef = useRef<DropTarget | null>(null)
    const canvasDropRef = useRef(false)
    const lastDragEndRef = useRef(0)
    const inlineEditRef = useRef<{ id: string; value: string } | null>(null)
    const history = useEditorHistory(editor)
    const sensors = useSensors(
      useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    )

    const promptTexts = useMemo(() => new Set(prompts.map((item) => item.text)), [prompts])
    const specialTexts = useMemo(
      () => prompts.filter((item) => item.kind === 'special').map((item) => item.text),
      [prompts],
    )

    const apply = useCallback(
      (next: PromptTag[]) => {
        history.commit()
        onChange(next)
      },
      [history, onChange],
    )

    const appendStandardText = useCallback(
      (text: string): boolean => {
        const trimmed = text.trim()
        if (trimmed.length === 0) {
          return false
        }
        let parsed: PromptTag[]
        try {
          parsed = stringToEditor(trimmed, specialTexts)
        } catch {
          toast.warning('无法解析粘贴的文本，请检查括号是否配对')
          return false
        }
        if (parsed.length === 0) {
          return false
        }
        apply([...editor, ...parsed])
        toast.success(`已粘贴 ${parsed.length} 个标签`)
        return true
      },
      [apply, editor, specialTexts],
    )

    useEffect(() => {
      onHistoryChange?.({ canUndo: history.canUndo, canRedo: history.canRedo })
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [history.canUndo, history.canRedo, onHistoryChange])

    useEffect(() => {
      setSelectedIds((previous) => {
        const next = previous.filter((id) => findTag(editor, id) !== null)
        return next.length === previous.length ? previous : next
      })
      const currentEdit = inlineEditRef.current
      if (currentEdit && findTag(editor, currentEdit.id) === null) {
        inlineEditRef.current = null
        setInlineEdit(null)
      }
    }, [editor])

    useImperativeHandle(
      ref,
      () => ({
        collapseAll: () => {
          onChange(
            editor.map((tag) =>
              isGroupPromptTag(tag) ? { ...tag, collapsed: true } : tag,
            ),
          )
        },
        uncollapseAll: () => {
          onChange(
            editor.map((tag) =>
              isGroupPromptTag(tag) ? { ...tag, collapsed: false } : tag,
            ),
          )
        },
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
        apply,
        appendStandardText,
        getSelectedIds: () => selectedIds,
      }),
      [editor, history, onChange, apply, appendStandardText, selectedIds],
    )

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

    const collectPrompt = async (tag: PromptTag) => {
      if (!(isMonoPromptTag(tag) || isLoraPromptTag(tag)) || isCollected(tag)) {
        toast.warning('不能添加已收藏或该类型的提示词')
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

    const translate = async (tag: PromptTag) => {
      if (!isMonoPromptTag(tag)) {
        return
      }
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
        apply(mapTagById(editor, tag.id, (current) => ({ ...current, translation })))
      } catch (error) {
        toast.error(errorMessage(error) || '翻译失败')
      } finally {
        setTranslatingId(null)
      }
    }

    const setDisabled = (targets: string[], disabled: boolean) => {
      apply(
        mapTagsByIds(editor, new Set(targets), (tag) => {
          if (isEolPromptTag(tag)) {
            return tag
          }
          return { ...tag, disabled }
        }),
      )
    }

    const deleteSelection = () => {
      if (selectedIds.length === 0) {
        return
      }
      apply(removeTagsByIds(editor, new Set(selectedIds)))
      setSelectedIds([])
    }

    const createGroupFromTag = (tag: PromptTag) => {
      if (!isMonoPromptTag(tag) && !isLoraPromptTag(tag)) {
        return
      }
      if (parentOf(editor, tag.id)) {
        return
      }
      const index = editor.findIndex((item) => item.id === tag.id)
      if (index === -1) {
        return
      }
      const group = makeGroup([tag])
      const draft = editor.slice()
      draft.splice(index, 1, group)
      apply(draft)
      setSelectedIds([group.id])
    }

    const ungroup = (group: GroupPromptTag) => {
      const index = editor.findIndex((item) => item.id === group.id)
      if (index === -1) {
        return
      }
      const draft = editor.slice()
      draft.splice(index, 1, ...group.subTags)
      apply(draft)
      setSelectedIds([])
    }

    const groupableSelection = () =>
      selectedIds
        .map((id) => findTag(editor, id))
        .filter(
          (tag): tag is PromptTag =>
            tag !== null &&
            !parentOf(editor, tag.id) &&
            (isMonoPromptTag(tag) || isLoraPromptTag(tag)),
        )

    const groupSelection = () => {
      const eligible = groupableSelection()
      if (eligible.length < 2) {
        toast.warning('至少需要 2 个顶层普通标签或 LoRA')
        return
      }
      const selectedSet = new Set(eligible.map((tag) => tag.id))
      const ordered = editor.filter((tag) => selectedSet.has(tag.id)) as SubTagPromptTag[]
      const firstIndex = editor.findIndex((tag) => selectedSet.has(tag.id))
      const remaining = selectedIds.filter((id) => !selectedSet.has(id))
      const draft = editor.filter((tag) => !selectedSet.has(tag.id))
      const group = makeGroup(ordered)
      draft.splice(Math.max(0, firstIndex), 0, group)
      apply(draft)
      setSelectedIds([group.id, ...remaining])
    }

    const collapseGroup = (group: GroupPromptTag) => {
      onChange(
        editor.map((tag) =>
          tag.id === group.id && isGroupPromptTag(tag)
            ? { ...tag, collapsed: !tag.collapsed }
            : tag,
        ),
      )
    }

    const selectedWeightTags = (): SubTagPromptTag[] => {
      const out: SubTagPromptTag[] = []
      for (const id of topMostIds(editor, selectedIds)) {
        const tag = findTag(editor, id)
        if (tag) {
          collectWeightTags(tag, out)
        }
      }
      return out
    }

    const selectedMonoTags = (): MonoPromptTag[] =>
      selectedWeightTags().filter((tag) => isMonoPromptTag(tag))

    const adjustSelectedWeight = (delta: number) => {
      const targets = selectedWeightTags()
      if (targets.length === 0) {
        return
      }
      apply(
        mapTagsByIds(editor, new Set(targets.map((tag) => tag.id)), (tag) => addWeight(tag, delta)),
      )
    }

    const setSelectedWeight = (value: string) => {
      const next = parseWeightInput(value)
      const targets = selectedWeightTags()
      if (next === null || targets.length === 0) {
        return
      }
      apply(
        mapTagsByIds(editor, new Set(targets.map((tag) => tag.id)), (tag) =>
          setWeightOnTag(tag, next),
        ),
      )
    }

    const resetSelectedWeight = () => {
      const targets = selectedWeightTags()
      if (targets.length === 0) {
        return
      }
      if (targets.every((tag) => weightIsDefault(tag.weight))) {
        toast.info('选中项权重已是默认值')
        return
      }
      apply(
        mapTagsByIds(editor, new Set(targets.map((tag) => tag.id)), (tag) => clearWeight(tag)),
      )
    }

    const addSelectedBracket = (bracket: Bracket) => {
      const targets = selectedMonoTags()
      if (targets.length === 0) {
        return
      }
      apply(
        mapTagsByIds(editor, new Set(targets.map((tag) => tag.id)), (tag) =>
          addBrackets(tag, bracket),
        ),
      )
    }

    const popSelectedBracket = () => {
      const targets = selectedMonoTags().filter(
        (tag) => isMonoPromptTag(tag) && tag.brackets.length > 0,
      )
      if (targets.length === 0) {
        toast.info('选中项没有可移除的括号')
        return
      }
      apply(
        mapTagsByIds(editor, new Set(targets.map((tag) => tag.id)), (tag) =>
          popBracketOnTag(tag),
        ),
      )
    }

    const clearSelectedBrackets = () => {
      const weightTags = selectedWeightTags()
      const monoIds = weightTags
        .filter(
          (tag) =>
            isMonoPromptTag(tag) &&
            (tag.brackets.length > 0 || !weightIsDefault(tag.weight)),
        )
        .map((tag) => tag.id)
      const loraIds = weightTags
        .filter((tag) => isLoraPromptTag(tag) && !weightIsDefault(tag.weight))
        .map((tag) => tag.id)
      if (monoIds.length === 0 && loraIds.length === 0) {
        toast.info(weightTags.length > 0 ? '选中项没有可清除的内容' : '选中项不支持清除操作')
        return
      }
      const monoSet = new Set(monoIds)
      const loraSet = new Set(loraIds)
      apply(
        mapTagsByIds(editor, new Set([...monoIds, ...loraIds]), (tag) => {
          if (monoSet.has(tag.id)) {
            return clearBrackets(tag)
          }
          if (loraSet.has(tag.id)) {
            return clearWeight(tag)
          }
          return tag
        }),
      )
    }

    const setSingleWeight = (tag: PromptTag, raw: string) => {
      const value = parseWeightInput(raw)
      if (value === null) {
        return
      }
      apply(mapTagById(editor, tag.id, (current) => setWeightOnTag(current, value)))
    }

    const setSingleGroupWeight = (group: GroupPromptTag, raw: string) => {
      const value = parseWeightInput(raw)
      if (value === null) {
        return
      }
      const ids = new Set(
        group.subTags.filter((sub) => isMonoPromptTag(sub) || isLoraPromptTag(sub)).map((sub) => sub.id),
      )
      apply(
        mapTagsByIds(editor, ids, (tag) => setWeightOnTag(tag, value)),
      )
    }

    const cancelInlineEdit = () => {
      inlineEditRef.current = null
      setInlineEdit(null)
    }

    const changeInlineValue = (value: string) => {
      const current = inlineEditRef.current
      if (!current) {
        return
      }
      const next = { ...current, value }
      inlineEditRef.current = next
      setInlineEdit(next)
    }

    const commitInlineEdit = () => {
      const edit = inlineEditRef.current
      inlineEditRef.current = null
      setInlineEdit(null)
      if (!edit) {
        return
      }
      const value = edit.value.trim()
      const tag = findTag(editor, edit.id)
      if (!value || !tag || isEolPromptTag(tag) || value === tag.text) {
        return
      }
      apply(mapTagById(editor, edit.id, (current) => ({ ...current, text: value })))
    }

    const startInlineEdit = (tag: PromptTag) => {
      if (isEolPromptTag(tag)) {
        return
      }
      const next = { id: tag.id, value: tag.text }
      inlineEditRef.current = next
      setInlineEdit(next)
    }

    const selectTag = (id: string) => {
      if (selectedIds.length === 1 && selectedIds[0] === id) {
        setSelectedIds([])
        return
      }
      setSelectedIds([id])
    }

    const toggleSelection = (id: string) => {
      setSelectedIds((previous) =>
        previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id],
      )
    }

    const isDragClick = () => performance.now() - lastDragEndRef.current < 250

    const finishDrag = () => {
      dragIdsRef.current = []
      dropTargetRef.current = null
      canvasDropRef.current = false
      setDraggingIds([])
      setDropTarget(null)
      setCanvasDropping(false)
      document.body.style.userSelect = ''
    }

    const dropOnTarget = (target: DropTarget) => {
      const ids = dragIdsRef.current
      if (ids.length === 0) {
        finishDrag()
        return
      }
      if (target.type !== 'tag' && ids.includes(target.id)) {
        finishDrag()
        return
      }
      const next =
        target.type === 'group-body'
          ? appendToGroup(editor, ids, target.id)
          : moveRelativeIn(editor, ids, target.id, target.after)
      if (!next) {
        toast.warning(
          target.type === 'group-body' ? '组内只允许普通标签或 LoRA' : '该移动不受支持',
        )
        finishDrag()
        return
      }
      apply(next)
      setSelectedIds(ids)
      finishDrag()
    }

    const dropOnCanvas = () => {
      const ids = dragIdsRef.current
      if (ids.length === 0) {
        finishDrag()
        return
      }
      const next = appendTopLevel(editor, ids)
      if (!next) {
        finishDrag()
        return
      }
      apply(next)
      setSelectedIds(ids)
      finishDrag()
    }

    const resolveDropTarget = useCallback((x: number, y: number) => {
      const root = rootRef.current
      const element = document.elementFromPoint(x, y) as HTMLElement | null
      let target: DropTarget | null = null
      const wasCanvas = canvasDropRef.current
      canvasDropRef.current = false
      const afterHalf = (el: HTMLElement) => {
        const rect = el.getBoundingClientRect()
        return x > rect.left + rect.width / 2
      }
      if (root && element && root.contains(element)) {
        const tail = element.closest<HTMLElement>('[data-group-tail]')
        const head = element.closest<HTMLElement>('[data-group-head]')
        const chip = element.closest<HTMLElement>('[data-tag-id]')
        const empty = element.closest<HTMLElement>('[data-group-empty]')
        if (tail) {
          const id = tail.dataset.groupTail ?? ''
          if (!dragIdsRef.current.includes(id)) {
            target = { type: 'group', id, after: true }
          }
        } else if (head) {
          const id = head.dataset.groupHead ?? ''
          if (!dragIdsRef.current.includes(id)) {
            target = { type: 'group', id, after: false }
          }
        } else if (chip) {
          const id = chip.dataset.tagId ?? ''
          const groupId = chip.dataset.groupParent
          if (
            !dragIdsRef.current.includes(id) &&
            !(groupId && dragIdsRef.current.includes(groupId))
          ) {
            target = {
              type: 'tag',
              id,
              after: afterHalf(chip),
              groupId: chip.dataset.groupParent ?? null,
            }
          }
        } else if (empty) {
          const id = empty.dataset.groupEmpty ?? ''
          if (!dragIdsRef.current.includes(id)) {
            target = { type: 'group-body', id }
          }
        } else {
          canvasDropRef.current = true
        }
      }
      const previous = dropTargetRef.current
      if (!sameDropTarget(previous, target)) {
        dropTargetRef.current = target
        setDropTarget(target)
      }
      if (wasCanvas !== canvasDropRef.current) {
        setCanvasDropping(canvasDropRef.current)
      }
    }, [])

    const handleDndStart = (event: DragStartEvent) => {
      const dragId =
        (event.active.data.current as { dragId?: string } | undefined)?.dragId ??
        String(event.active.id)
      const ids =
        selectedIds.includes(dragId) && selectedIds.length > 1
          ? topMostIds(editor, selectedIds)
          : [dragId]
      if (!selectedIds.includes(dragId)) {
        setSelectedIds([dragId])
      }
      dragIdsRef.current = ids
      dropTargetRef.current = null
      canvasDropRef.current = false
      setDraggingIds(ids)
      setDropTarget(null)
      document.body.style.userSelect = 'none'
    }

    const dragPoint = (event: DragMoveEvent | DragEndEvent) => {
      const activator = event.activatorEvent as PointerEvent | undefined
      if (!activator || typeof activator.clientX !== 'number') {
        return null
      }
      return {
        x: activator.clientX + event.delta.x,
        y: activator.clientY + event.delta.y,
      }
    }

    const handleDndMove = (event: DragMoveEvent) => {
      const point = dragPoint(event)
      if (point) {
        resolveDropTarget(point.x, point.y)
      }
    }

    const handleDndEnd = (event: DragEndEvent) => {
      const point = dragPoint(event)
      if (point) {
        resolveDropTarget(point.x, point.y)
      }
      lastDragEndRef.current = performance.now()
      const target = dropTargetRef.current
      const canvas = canvasDropRef.current
      document.body.style.userSelect = ''
      if (target) {
        dropOnTarget(target)
      } else if (canvas) {
        dropOnCanvas()
      } else {
        finishDrag()
      }
    }

    const handleKeyDown = (event: React.KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
        return
      }
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return
      }
      if (event.key === 'Escape') {
        setSelectedIds([])
        cancelInlineEdit()
        return
      }
      if (selectedIds.length === 0) {
        return
      }
      const primary = findTag(editor, selectedIds[0])
      const key = event.key.toLowerCase()
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        const ids = walkTags(editor).map((entry) => entry.tag.id)
        const index = ids.indexOf(selectedIds[0])
        if (index === -1) {
          return
        }
        event.preventDefault()
        const next = ids[index + (event.key === 'ArrowRight' ? 1 : -1)]
        if (next) {
          setSelectedIds([next])
        }
        return
      }
      if (event.key === ' ') {
        event.preventDefault()
        if (selectedIds.length > 1) {
          const tags = selectedIds.map((id) => findTag(editor, id)).filter(Boolean) as PromptTag[]
          const allDisabled = tags.every(
            (tag) => tag.disabled || Boolean(parentOf(editor, tag.id)?.disabled),
          )
          setDisabled(
            topMostIds(editor, selectedIds),
            !allDisabled,
          )
        } else if (primary && !isEolPromptTag(primary)) {
          setDisabled([primary.id], !primary.disabled)
        }
        return
      }
      if (key === 'd') {
        event.preventDefault()
        deleteSelection()
        return
      }
      if (key === 'g') {
        event.preventDefault()
        if (selectedIds.length > 1) {
          groupSelection()
        } else if (primary && isGroupPromptTag(primary)) {
          ungroup(primary)
        } else if (primary && parentOf(editor, primary.id)) {
          toast.warning('组内标签不能再次建组')
        } else if (primary) {
          createGroupFromTag(primary)
        }
        return
      }
      if (key === 'r') {
        event.preventDefault()
        clearSelectedBrackets()
        return
      }
      if (key === 'q' || key === 'e') {
        event.preventDefault()
        adjustSelectedWeight(key === 'e' ? 0.1 : -0.1)
      }
    }

    const positionInspector = useCallback(() => {
      if (!active || selectedIds.length === 0) {
        setInspectorPos(null)
        return
      }
      let element: HTMLElement | null = null
      for (const id of selectedIds) {
        element = rootRef.current?.querySelector<HTMLElement>(`[data-tag-id="${id}"]`) ?? null
        if (element) {
          break
        }
      }
      if (!element) {
        setInspectorPos(null)
        return
      }
      const rect = element.getBoundingClientRect()
      const width = inspectorRef.current?.offsetWidth ?? 288
      const height = inspectorRef.current?.offsetHeight ?? 280
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
      let top = rect.bottom + 8
      if (top + height > window.innerHeight - 8) {
        top = rect.top - height - 8
      }
      top = Math.max(8, Math.min(top, window.innerHeight - height - 8))
      setInspectorPos((previous) =>
        previous && Math.abs(previous.left - left) < 0.5 && Math.abs(previous.top - top) < 0.5
          ? previous
          : { left, top },
      )
    }, [active, selectedIds])

    useLayoutEffect(() => {
      positionInspector()
    }, [positionInspector, editor, inlineEdit, inspectorPos])

    useEffect(() => {
      if (!active || selectedIds.length === 0) {
        return
      }
      const handler = () => positionInspector()
      window.addEventListener('resize', handler)
      const scrollParent = rootRef.current?.parentElement
      scrollParent?.addEventListener('scroll', handler)
      return () => {
        window.removeEventListener('resize', handler)
        scrollParent?.removeEventListener('scroll', handler)
      }
    }, [active, selectedIds.length, positionInspector])

    useEffect(() => {
      if (!active || selectedIds.length === 0) {
        return
      }
      const handler = (event: PointerEvent) => {
        const target = event.target as HTMLElement | null
        if (!target) {
          return
        }
        if (target.closest('[data-prompt-inspector]')) {
          return
        }
        if (target.closest('[data-prompt-editor]')) {
          return
        }
        setSelectedIds([])
      }
      document.addEventListener('pointerdown', handler, true)
      return () => document.removeEventListener('pointerdown', handler, true)
    }, [active, selectedIds.length])

    const renderChip = (tag: PromptTag, parent: GroupPromptTag | null) => {
      const disabled = tag.disabled || Boolean(parent?.disabled)
      const collected = isCollected(tag)
      const selected = selectedIds.includes(tag.id)
      const bracketOpen = isMonoPromptTag(tag)
        ? tag.brackets.map((bracket) => (bracket === Bracket.Round ? '(' : '[')).join('')
        : ''
      const bracketClose = isMonoPromptTag(tag)
        ? [...tag.brackets]
            .reverse()
            .map((bracket) => (bracket === Bracket.Round ? ')' : ']'))
            .join('')
        : ''
      const weight =
        (isMonoPromptTag(tag) || isLoraPromptTag(tag)) && !weightIsDefault(tag.weight)
          ? tag.weight
          : ''
      const tip = `${semanticLabel(tag, Boolean(parent?.disabled))} · ${promptTagToString(
        tag,
        true,
        true,
        true,
        false,
        false,
      ).replace(/\n/g, 'EOL')}`
      const droppingBefore =
        dropTarget?.type === 'tag' && dropTarget.id === tag.id && !dropTarget.after
      const droppingAfter =
        dropTarget?.type === 'tag' && dropTarget.id === tag.id && dropTarget.after
      return (
        <DraggableItem key={tag.id} id={tag.id} dragId={tag.id}>
          {({ setNodeRef, attributes, listeners }) => (
            <div
              ref={setNodeRef}
              {...attributes}
              {...listeners}
              data-tag-id={tag.id}
              data-group-parent={parent?.id}
              title={tip}
              onClick={(event) => {
            if (isDragClick()) {
              return
            }
            if (event.ctrlKey || event.metaKey) {
              event.preventDefault()
              toggleSelection(tag.id)
              return
            }
            selectTag(tag.id)
          }}
          onDoubleClick={(event) => {
            event.stopPropagation()
            startInlineEdit(tag)
          }}
          onContextMenu={(event) => {
            event.preventDefault()
            setSelectedIds([tag.id])
          }}
          className={cn(
            'relative inline-flex max-w-full cursor-grab items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold transition-colors select-none outline-none active:cursor-grabbing',
            chipClass(tag, disabled, collected),
            selected && 'ring-2 ring-ring',
            draggingIds.includes(tag.id) && 'opacity-50',

          )}
        >
          {droppingBefore ? (
            <span className="pointer-events-none absolute inset-y-0 -left-1 z-10 w-0.5 rounded-full bg-primary" />
          ) : null}
          {parent ? (
            <span
              className={cn(
                'size-1 shrink-0 rounded-full',
                parent.disabled ? 'bg-tag-disabled-foreground/60' : 'bg-current opacity-70',
              )}
              aria-hidden
            />
          ) : null}
          {bracketOpen ? <span className="opacity-60">{bracketOpen}</span> : null}
          {isLoraPromptTag(tag) ? <span className="opacity-70">L</span> : null}
          {isSpecialPromptTag(tag) ? <span className="opacity-70">*</span> : null}
          {inlineEdit?.id === tag.id ? (
            <input
              autoFocus
              value={inlineEdit.value}
              onChange={(event) => changeInlineValue(event.target.value)}
              onClick={(event) => event.stopPropagation()}
              onPointerDown={(event) => event.stopPropagation()}
              onDoubleClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  commitInlineEdit()
                } else if (event.key === 'Escape') {
                  event.preventDefault()
                  cancelInlineEdit()
                }
              }}
              onBlur={commitInlineEdit}
              className="w-36 min-w-12 rounded bg-background/80 px-1 text-[11px] text-foreground outline-none"
            />
          ) : (
            <span className="truncate">
              {isEolPromptTag(tag) ? 'EOL' : highlight(tag.text, searchText)}
            </span>
          )}
          {weight ? (
            <span className="rounded bg-foreground/10 px-1 text-[10px]">x{weight}</span>
          ) : null}
          {bracketClose ? <span className="opacity-60">{bracketClose}</span> : null}
          {droppingAfter ? (
            <span className="pointer-events-none absolute inset-y-0 -right-1 z-10 w-0.5 rounded-full bg-primary" />
          ) : null}
            </div>
          )}
        </DraggableItem>
      )
    }

    const renderGroupHead = (group: GroupPromptTag) => {
      const selected = selectedIds.includes(group.id)
      const dropping =
        dropTarget?.type === 'group' && dropTarget.id === group.id && !dropTarget.after
      return (
        <DraggableItem key={`${group.id}:head`} id={`${group.id}:head`} dragId={group.id}>
          {({ setNodeRef, attributes, listeners }) => (
            <div
              ref={setNodeRef}
              {...attributes}
              {...listeners}
              data-tag-id={group.id}
              data-group-head={group.id}
              title={`${group.disabled ? '组已禁用' : '分组'} · ${group.text}`}
              onClick={(event) => {
            if (isDragClick()) {
              return
            }
            if (event.ctrlKey || event.metaKey) {
              event.preventDefault()
              toggleSelection(group.id)
              return
            }
            selectTag(group.id)
          }}
          onDoubleClick={(event) => {
            if ((event.target as HTMLElement).closest('button')) {
              return
            }
            event.stopPropagation()
            startInlineEdit(group)
          }}
          onContextMenu={(event) => {
            event.preventDefault()
            setSelectedIds([group.id])
          }}
          className={cn(
            'relative flex min-h-6 shrink-0 cursor-grab items-center gap-0.5 rounded-md border border-dashed bg-background/50 px-1.5 transition-colors select-none outline-none active:cursor-grabbing',
            selected
              ? 'border-primary ring-1 ring-primary'
              : group.disabled
                ? 'border-border/80'
                : group.collapsed
                  ? 'border-border/80'
                  : 'border-primary/35',
            draggingIds.includes(group.id) && 'opacity-50',
          )}
        >
          {dropping ? (
            <span className="pointer-events-none absolute inset-y-0 -left-1 z-10 w-0.5 rounded-full bg-primary" />
          ) : null}
          <button
            type="button"
            aria-label={group.collapsed ? '展开组' : '折叠组'}
            onClick={(event) => {
              event.stopPropagation()
              collapseGroup(group)
            }}
            onPointerDown={(event) => event.stopPropagation()}
            className="flex size-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-foreground/10 hover:text-foreground [&_svg]:size-3"
          >
            <ChevronRight className={cn(!group.collapsed && 'rotate-90')} />
          </button>
          {inlineEdit?.id === group.id ? (
            <input
              autoFocus
              value={inlineEdit.value}
              onChange={(event) => changeInlineValue(event.target.value)}
              onClick={(event) => event.stopPropagation()}
              onPointerDown={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  commitInlineEdit()
                } else if (event.key === 'Escape') {
                  event.preventDefault()
                  cancelInlineEdit()
                }
              }}
              onBlur={commitInlineEdit}
              className="w-36 min-w-12 rounded border border-input bg-background px-1 text-[11px] outline-none"
            />
          ) : (
            <span
              className={cn(
                'max-w-40 truncate text-[11px] font-bold',
                group.disabled && 'line-through opacity-55',
              )}
            >
              {highlight(group.text, searchText)}
            </span>
          )}
          <span
            className={cn(
              'ml-0.5 shrink-0 rounded-full px-1 text-[9px] font-bold',
              group.collapsed || group.disabled
                ? 'bg-background/60 text-muted-foreground'
                : 'bg-primary/10 text-primary/80',
            )}
          >
            {group.subTags.length}
          </span>
            </div>
          )}
        </DraggableItem>
      )
    }

    const renderGroupTail = (group: GroupPromptTag) => {
      const selected = selectedIds.includes(group.id)
      const dropping =
        dropTarget?.type === 'group' && dropTarget.id === group.id && dropTarget.after
      return (
        <DraggableItem key={`${group.id}:tail`} id={`${group.id}:tail`} dragId={group.id}>
          {({ setNodeRef, attributes, listeners }) => (
            <div
              ref={setNodeRef}
              {...attributes}
              {...listeners}
              data-group-tail={group.id}
              aria-label={`组结束 · ${group.text}`}
              title={`组结束 · ${group.text}`}
              onClick={(event) => {
            if (isDragClick()) {
              return
            }
            if (event.ctrlKey || event.metaKey) {
              event.preventDefault()
              toggleSelection(group.id)
              return
            }
            selectTag(group.id)
          }}
          onContextMenu={(event) => {
            event.preventDefault()
            setSelectedIds([group.id])
          }}
          className={cn(
            'relative flex h-6 w-4 shrink-0 cursor-grab items-center justify-center rounded transition-colors select-none outline-none active:cursor-grabbing',
            selected
              ? 'text-primary'
              : group.collapsed || group.disabled
                ? 'text-muted-foreground'
                : 'text-primary/60',
            group.disabled && 'opacity-60',
            draggingIds.includes(group.id) && 'opacity-50',
          )}
        >
          {dropping ? (
            <span className="pointer-events-none absolute inset-y-0 -right-1 z-10 w-0.5 rounded-full bg-primary" />
          ) : null}
              <span className="h-3 w-0.5 rounded-full bg-current opacity-60" />
            </div>
          )}
        </DraggableItem>
      )
    }

    const renderInspector = (): ReactNode => {
      if (selectedIds.length === 0) {
        return null
      }
      if (selectedIds.length > 1) {
        const tags = selectedIds
          .map((id) => findTag(editor, id))
          .filter((tag): tag is PromptTag => tag !== null)
        const weightTags = selectedWeightTags()
        const monos = selectedMonoTags()
        const groupable = groupableSelection()
        const allDisabled =
          tags.length > 0 &&
          tags.every((tag) => tag.disabled || Boolean(parentOf(editor, tag.id)?.disabled))
        const canDisable = tags.some((tag) => !isEolPromptTag(tag))
        const kindNames: Record<string, string> = {
          [PromptTagKind.Mono]: '普通',
          [PromptTagKind.Lora]: 'LoRA',
          [PromptTagKind.Special]: '特殊',
          [PromptTagKind.Eol]: 'EOL',
          [PromptTagKind.Group]: '组',
        }
        const counts = new Map<string, number>()
        for (const tag of tags) {
          counts.set(tag.kind, (counts.get(tag.kind) ?? 0) + 1)
        }
        const sum = [...counts.entries()]
          .map(([kind, count]) => `${kindNames[kind] ?? kind} ${count}`)
          .join(' · ')
        return (
          <>
            <div className="flex items-center gap-1.5 border-b border-border/70 pb-1.5">
              <span className="size-2 shrink-0 rounded-full bg-primary ring-2 ring-background" />
              <span className="flex-1 text-xs font-medium">多选 {tags.length} 个</span>
              <button
                type="button"
                aria-label="取消选择"
                className="flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                onClick={() => setSelectedIds([])}
              >
                ×
              </button>
            </div>
            <InspectorRow label="范围">
              <span className="truncate text-[11px] text-muted-foreground">{sum}</span>
            </InspectorRow>
            {weightTags.length > 0 ? (
              <InspectorRow label="权重">
                <MiniButton onClick={() => adjustSelectedWeight(-0.1)}>−</MiniButton>
                <input
                  key={`multi:${weightTags.map((tag) => tag.weight).join(',')}`}
                  defaultValue={
                    weightTags.every((tag) => tag.weight === weightTags[0].weight)
                      ? weightIsDefault(weightTags[0].weight)
                        ? '1'
                        : weightTags[0].weight
                      : ''
                  }
                  placeholder="混合"
                  inputMode="decimal"
                  aria-label="统一权重"
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.currentTarget.blur()
                    }
                    const key = event.key.toLowerCase()
                    if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
                      event.stopPropagation()
                    }
                  }}
                  onBlur={(event) => setSelectedWeight(event.currentTarget.value)}
                  className="h-6 w-16 rounded-md border border-input bg-background/60 px-1.5 text-[11px] outline-none focus:border-ring"
                />
                <MiniButton onClick={() => adjustSelectedWeight(0.1)}>+</MiniButton>
                <MiniButton onClick={resetSelectedWeight}>重置</MiniButton>
              </InspectorRow>
            ) : null}
            {monos.length > 0 ? (
              <InspectorRow label="括号">
                <MiniButton onClick={() => addSelectedBracket(Bracket.Round)}>+ ( )</MiniButton>
                <MiniButton onClick={() => addSelectedBracket(Bracket.Square)}>+ [ ]</MiniButton>
                <MiniButton onClick={popSelectedBracket}>− 一层</MiniButton>
                <MiniButton onClick={clearSelectedBrackets}>清除</MiniButton>
              </InspectorRow>
            ) : null}
            <InspectorRow label="禁用">
              <Switch
                size="sm"
                checked={allDisabled}
                disabled={!canDisable}
                onCheckedChange={(checked) =>
                  setDisabled(topMostIds(editor, selectedIds), checked)
                }
              />
              <span className="text-[11px] text-muted-foreground">
                {allDisabled ? '全部禁用' : '全部启用'}
              </span>
            </InspectorRow>
            <div className="flex items-center gap-1 border-t border-border/70 pt-1.5">
              {groupable.length > 0 ? (
                <MiniButton disabled={groupable.length < 2} onClick={groupSelection}>
                  建组
                </MiniButton>
              ) : null}
              <span className="flex-1" />
              <MiniButton danger onClick={deleteSelection}>
                删除
              </MiniButton>
            </div>
          </>
        )
      }

      const tag = findTag(editor, selectedIds[0])
      if (!tag) {
        return null
      }
      const parent = parentOf(editor, tag.id)
      const titleInput = (
        <input
          key={`${tag.id}:${isEolPromptTag(tag) ? 'EOL' : tag.text}`}
          defaultValue={isEolPromptTag(tag) ? 'EOL' : tag.text}
          disabled={isEolPromptTag(tag)}
          spellCheck={false}
          aria-label="标签文本"
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.currentTarget.blur()
            }
            const key = event.key.toLowerCase()
            if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
              event.stopPropagation()
            }
          }}
          onBlur={(event) => {
            const value = event.currentTarget.value.trim()
            if (!value || isEolPromptTag(tag) || value === tag.text) {
              return
            }
            apply(mapTagById(editor, tag.id, (current) => ({ ...current, text: value })))
          }}
          className="h-6 min-w-0 flex-1 rounded-md border border-transparent bg-muted/40 px-1.5 text-xs font-medium outline-none focus:border-ring focus:bg-background disabled:opacity-60"
        />
      )

      if (isGroupPromptTag(tag)) {
        const adjustable = tag.subTags.filter(
          (sub) => isMonoPromptTag(sub) || isLoraPromptTag(sub),
        )
        const monos = tag.subTags.filter((sub) => isMonoPromptTag(sub))
        return (
          <>
            <div className="flex items-center gap-1.5 border-b border-border/70 pb-1.5">
              <span className="size-2 shrink-0 rounded-full bg-tag-group-foreground ring-2 ring-background" />
              {titleInput}
              <button
                type="button"
                aria-label="关闭检查器"
                className="flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                onClick={() => setSelectedIds([])}
              >
                ×
              </button>
            </div>
            <InspectorRow label="子标签">
              <span className="text-[11px] text-muted-foreground">
                {adjustable.length} 个可调 · {monos.length} 个普通
              </span>
            </InspectorRow>
            <InspectorRow label="权重">
              <MiniButton onClick={() => adjustSelectedWeight(-0.1)}>−</MiniButton>
              <input
                key={`group:${tag.id}:${tag.subTags.map((sub) => sub.weight).join(',')}`}
                defaultValue={
                  adjustable.length > 0 &&
                  adjustable.every((sub) => sub.weight === adjustable[0].weight)
                    ? weightIsDefault(adjustable[0].weight)
                      ? '1'
                      : adjustable[0].weight
                    : ''
                }
                placeholder="混合"
                inputMode="decimal"
                aria-label="组权重"
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.currentTarget.blur()
                  }
                  const key = event.key.toLowerCase()
                  if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
                    event.stopPropagation()
                  }
                }}
                onBlur={(event) => setSingleGroupWeight(tag, event.currentTarget.value)}
                className="h-6 w-16 rounded-md border border-input bg-background/60 px-1.5 text-[11px] outline-none focus:border-ring"
              />
              <MiniButton onClick={() => adjustSelectedWeight(0.1)}>+</MiniButton>
              <MiniButton onClick={resetSelectedWeight}>重置</MiniButton>
            </InspectorRow>
            {monos.length > 0 ? (
              <InspectorRow label="括号">
                <MiniButton onClick={() => addSelectedBracket(Bracket.Round)}>+ ( )</MiniButton>
                <MiniButton onClick={() => addSelectedBracket(Bracket.Square)}>+ [ ]</MiniButton>
                <MiniButton onClick={popSelectedBracket}>− 一层</MiniButton>
                <MiniButton onClick={clearSelectedBrackets}>清除</MiniButton>
              </InspectorRow>
            ) : null}
            <InspectorRow label="折叠">
              <Switch
                size="sm"
                checked={tag.collapsed}
                onCheckedChange={() => collapseGroup(tag)}
              />
              <span className="text-[11px] text-muted-foreground">
                {tag.collapsed ? '已折叠' : '展开中'}
              </span>
            </InspectorRow>
            <div className="flex items-center gap-1 border-t border-border/70 pt-1.5">
              <MiniButton onClick={() => setDisabled([tag.id], !tag.disabled)}>
                {tag.disabled ? '启用' : '禁用'}
              </MiniButton>
              <MiniButton onClick={() => ungroup(tag)}>解组</MiniButton>
              <span className="flex-1" />
              <MiniButton danger onClick={deleteSelection}>
                删除
              </MiniButton>
            </div>
            <div className="text-[10px] leading-4 text-muted-foreground">
              {tag.disabled
                ? '组已禁用；启用后恢复子标签原有禁用状态'
                : '统一操作只作用于本组；拖动组头可排序'}
            </div>
          </>
        )
      }

      if (isSpecialPromptTag(tag) || isEolPromptTag(tag)) {
        return (
          <>
            <div className="flex items-center gap-1.5 border-b border-border/70 pb-1.5">
              <span
                className={cn(
                  'size-2 shrink-0 rounded-full ring-2 ring-background',
                  isEolPromptTag(tag) ? 'bg-tag-eol' : 'bg-tag-special',
                )}
              />
              {titleInput}
              <button
                type="button"
                aria-label="关闭检查器"
                className="flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                onClick={() => setSelectedIds([])}
              >
                ×
              </button>
            </div>
            <InspectorRow label="类型">
              <span className="text-[11px] text-muted-foreground">
                {isEolPromptTag(tag) ? '换行符' : '特殊词，保持原样输出'}
              </span>
            </InspectorRow>
            <div className="flex items-center gap-1 border-t border-border/70 pt-1.5">
              {isSpecialPromptTag(tag) ? (
                <MiniButton onClick={() => setDisabled([tag.id], !tag.disabled)}>
                  {tag.disabled ? '启用' : '禁用'}
                </MiniButton>
              ) : null}
              <span className="flex-1" />
              <MiniButton danger onClick={deleteSelection}>
                删除
              </MiniButton>
            </div>
            <div className="text-[10px] leading-4 text-muted-foreground">
              {isEolPromptTag(tag) ? 'EOL 不可编辑或加权；按 D 删除' : '空格 禁用 · D 删除'}
            </div>
          </>
        )
      }

      const collected = isCollected(tag)
      return (
        <>
          <div className="flex items-center gap-1.5 border-b border-border/70 pb-1.5">
            <span
              className="size-2 shrink-0 rounded-full bg-tag-unselected ring-2 ring-background"
            />
            {titleInput}
            <button
              type="button"
              aria-label="关闭检查器"
              className="flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              onClick={() => setSelectedIds([])}
            >
              ×
            </button>
          </div>
          <InspectorRow label="权重">
            <MiniButton onClick={() => adjustSelectedWeight(-0.1)}>−</MiniButton>
            <input
              key={`${tag.id}:${tag.weight}`}
              defaultValue={weightIsDefault(tag.weight) ? '1' : tag.weight}
              inputMode="decimal"
              aria-label="权重数值"
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.currentTarget.blur()
                }
                const key = event.key.toLowerCase()
                if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
                  event.stopPropagation()
                }
              }}
              onBlur={(event) => {
                setSingleWeight(tag, event.currentTarget.value)
              }}
              className="h-6 w-16 rounded-md border border-input bg-background/60 px-1.5 text-[11px] outline-none focus:border-ring"
            />
            <MiniButton onClick={() => adjustSelectedWeight(0.1)}>+</MiniButton>
            <MiniButton
              onClick={() => {
                apply(mapTagById(editor, tag.id, (current) => clearWeight(current)))
              }}
            >
              {isLoraPromptTag(tag) ? '清除' : '↺'}
            </MiniButton>
          </InspectorRow>
          {isMonoPromptTag(tag) ? (
            <InspectorRow label="括号">
              <MiniButton onClick={() => addSelectedBracket(Bracket.Round)}>+ ( )</MiniButton>
              <MiniButton onClick={() => addSelectedBracket(Bracket.Square)}>+ [ ]</MiniButton>
              <MiniButton onClick={popSelectedBracket}>− 一层</MiniButton>
              <MiniButton onClick={clearSelectedBrackets}>清除</MiniButton>
            </InspectorRow>
          ) : null}
          {isMonoPromptTag(tag) ? (
            <InspectorRow label="译">
              {tag.translation.length > 0 ? (
                <span className="truncate text-[11px] text-muted-foreground" title={tag.translation}>
                  {tag.translation}
                </span>
              ) : (
                <MiniButton
                  disabled={translatingId === tag.id}
                  onClick={() => void translate(tag)}
                >
                  <Languages className="inline size-3" /> {translatingId === tag.id ? '翻译中…' : 'AI 翻译'}
                </MiniButton>
              )}
            </InspectorRow>
          ) : (
            <InspectorRow label="译">
              <span className="text-[11px] text-muted-foreground">LoRA 无翻译</span>
            </InspectorRow>
          )}
          <div className="flex flex-wrap items-center gap-1 border-t border-border/70 pt-1.5">
            <MiniButton onClick={() => setDisabled([tag.id], !tag.disabled)}>
              {tag.disabled ? '启用' : '禁用'}
            </MiniButton>
            {!parent ? <MiniButton onClick={() => createGroupFromTag(tag)}>建组</MiniButton> : null}
            {!collected ? (
              <MiniButton onClick={() => void collectPrompt(tag)}>
                <Star className="inline size-3" /> 收藏
              </MiniButton>
            ) : (
              <MiniButton onClick={() => selectPrompt(tag)}>
                <ExternalLink className="inline size-3" /> 详情
              </MiniButton>
            )}
            <span className="flex-1" />
            <MiniButton danger onClick={deleteSelection}>
              删除
            </MiniButton>
          </div>
          <div className="text-[10px] leading-4 text-muted-foreground">
            <kbd>空格</kbd> 禁用 <kbd>G</kbd> 组 <kbd>D</kbd> 删除 <kbd>R</kbd> 清除{' '}
            <kbd>Q</kbd>/<kbd>E</kbd> 权重
          </div>
        </>
      )
    }

    const draggedTag = draggingIds[0] ? findTag(editor, draggingIds[0]) : null
    const overlayLabel =
      draggingIds.length > 1
        ? `移动 ${draggingIds.length} 个标签`
        : draggedTag && !isEolPromptTag(draggedTag)
          ? draggedTag.text
          : '标签'


    return (
      <DndContext
        sensors={sensors}
        onDragStart={handleDndStart}
        onDragMove={handleDndMove}
        onDragEnd={handleDndEnd}
        onDragCancel={finishDrag}
      >
      <div
        ref={rootRef}
        data-prompt-editor
        role="presentation"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onClick={(event) => {
          if (isDragClick()) {
            return
          }
          const target = event.target as HTMLElement
          if (target.closest('[data-prompt-inspector]')) {
            return
          }
          if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA') {
            rootRef.current?.focus({ preventScroll: true })
          }
          if (!target.closest('[data-tag-id], [data-group-tail]')) {
            setSelectedIds([])
          }
        }}
        onBlur={(event) => {
          const next = event.relatedTarget as HTMLElement | null
          if (next?.closest('[data-prompt-inspector]') || (next && rootRef.current?.contains(next))) {
            return
          }
          setSelectedIds([])
        }}
        className="flex min-h-full flex-wrap content-start items-start gap-x-1 gap-y-0.5 rounded-sm p-1 outline-none"
      >
        {editor.length === 0 ? (
          <span className="px-1 py-0.5 text-[11px] text-muted-foreground">
            点击下方搜索框或右侧提示词卡片添加标签
          </span>
        ) : null}
        {editor.flatMap<ReactNode>((tag) => {
          if (!isGroupPromptTag(tag)) {
            return [renderChip(tag, null)]
          }
          const items: ReactNode[] = [renderGroupHead(tag)]
          if (!tag.collapsed) {
            if (tag.subTags.length === 0) {
              const emptyDropping =
                dropTarget?.type === 'group-body' && dropTarget.id === tag.id
              items.push(
                <span
                  key={`${tag.id}:empty`}
                  data-group-empty={tag.id}
                  className={cn(
                    'flex h-6 items-center rounded-md border border-dashed border-primary/25 px-1.5 text-[10px] text-primary/60',
                    emptyDropping && 'ring-2 ring-primary',
                  )}
                >
                  拖入标签
                </span>,
              )
            } else {
              items.push(...tag.subTags.map((sub) => renderChip(sub, tag)))
            }
            items.push(renderGroupTail(tag))
          }
          return items
        })}
        {canvasDropping ? (
          <span aria-hidden className="my-0.5 h-6 w-0.5 shrink-0 rounded-full bg-primary" />
        ) : null}

        {active && draggingIds.length === 0 && selectedIds.length > 0 && inspectorPos
          ? createPortal(
              <div
                ref={inspectorRef}
                data-prompt-inspector
                tabIndex={-1}
                onPointerDown={(event) => {
                  const target = event.target as HTMLElement
                  if (
                    target.tagName !== 'INPUT' &&
                    target.tagName !== 'TEXTAREA' &&
                    target.tagName !== 'SELECT'
                  ) {
                    event.currentTarget.focus({ preventScroll: true })
                  }
                }}
                style={{ left: inspectorPos.left, top: inspectorPos.top }}
                className="fixed z-50 flex max-h-[70vh] w-72 flex-col gap-1.5 overflow-y-auto rounded-lg border border-border bg-popover p-2 text-popover-foreground shadow-lg ring-1 ring-foreground/5"
              >
                {renderInspector()}
              </div>,
              document.body,
            )
          : null}
      </div>
      <DragOverlay
        dropAnimation={null}
        style={{ pointerEvents: 'none', width: 'auto', height: 'auto' }}
      >
        {draggingIds.length > 0 ? (
          <div className="pointer-events-none translate-x-3 -translate-y-8 whitespace-nowrap rounded-md border border-primary bg-popover px-2 py-1 text-[11px] font-semibold text-popover-foreground shadow-lg">
            {overlayLabel}
          </div>
        ) : null}
      </DragOverlay>
      </DndContext>
    )
  },
)
