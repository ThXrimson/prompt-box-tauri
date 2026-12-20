import { isGroupPromptTag, isLoraPromptTag, isMonoPromptTag } from './prompt-tag'
import type { PromptTag, SubTagPromptTag } from './prompt-tag'

export type PromptTagDropTarget =
  | { type: 'tag'; id: string; after: boolean; groupId: string | null }
  | { type: 'group'; id: string; after: boolean }
  | { type: 'group-body'; id: string }
  | { type: 'canvas' }

/** Projects a drop without changing the editor or committing history. */
export function movePromptTags(
  editor: PromptTag[],
  ids: string[],
  target: PromptTagDropTarget,
): PromptTag[] | null {
  if (ids.length === 0) return null
  const wanted = new Set(ids)
  const moving: PromptTag[] = []
  for (const tag of editor) {
    if (wanted.has(tag.id)) moving.push(tag)
    else if (isGroupPromptTag(tag)) {
      for (const sub of tag.subTags) {
        if (wanted.has(sub.id)) moving.push(sub)
      }
    }
  }
  if (moving.length === 0) return null
  if (target.type !== 'canvas' && moving.some((tag) =>
    tag.id === target.id || (isGroupPromptTag(tag) && tag.subTags.some((sub) => sub.id === target.id)),
  )) return null

  const destination = target.type === 'canvas' ? null : editor.find((tag) =>
    tag.id === target.id || (isGroupPromptTag(tag) && tag.subTags.some((sub) => sub.id === target.id)),
  )
  if (target.type !== 'canvas' && !destination) return null
  const intoGroup = target.type === 'group-body' || (
    target.type === 'tag' && destination && isGroupPromptTag(destination) && destination.id !== target.id
  )
  if (target.type === 'group-body' && (!destination || !isGroupPromptTag(destination) || destination.id !== target.id)) return null
  if (intoGroup && moving.some((tag) => !isMonoPromptTag(tag) && !isLoraPromptTag(tag))) return null

  const remaining: PromptTag[] = []
  for (const tag of editor) {
    if (wanted.has(tag.id)) continue
    if (isGroupPromptTag(tag) && tag.subTags.some((sub) => wanted.has(sub.id))) {
      remaining.push({ ...tag, subTags: tag.subTags.filter((sub) => !wanted.has(sub.id)) })
    } else remaining.push(tag)
  }
  if (target.type === 'canvas') remaining.push(...moving)
  else if (intoGroup && destination) {
    const index = remaining.findIndex((tag) => tag.id === destination.id)
    const group = remaining[index]
    if (!isGroupPromptTag(group)) return null
    const subTags = [...group.subTags]
    const insertAt = target.type === 'group-body'
      ? subTags.length
      : subTags.findIndex((sub) => sub.id === target.id) + ('after' in target && target.after ? 1 : 0)
    subTags.splice(insertAt, 0, ...(moving as SubTagPromptTag[]))
    remaining[index] = { ...group, subTags, collapsed: target.type === 'group-body' ? false : group.collapsed }
  } else {
    const index = remaining.findIndex((tag) => tag.id === target.id)
    remaining.splice(index + ('after' in target && target.after ? 1 : 0), 0, ...moving)
  }

  // Hovering an adjacent slot must not re-render the preview or create an undo entry.
  const unchanged = remaining.length === editor.length && remaining.every((tag, index) => {
    const original = editor[index]
    return tag === original || (
      isGroupPromptTag(tag) && isGroupPromptTag(original) && tag.id === original.id &&
      tag.collapsed === original.collapsed && tag.subTags.length === original.subTags.length &&
      tag.subTags.every((sub, subIndex) => sub === original.subTags[subIndex])
    )
  })
  return unchanged ? editor : remaining
}
