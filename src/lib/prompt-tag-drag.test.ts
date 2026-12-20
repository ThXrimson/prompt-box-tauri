import { describe, expect, it } from 'vitest'

import { EditorHistory } from './history'
import { movePromptTags } from './prompt-tag-drag'
import { PromptTagKind } from './prompt-tag'
import type { GroupPromptTag, MonoPromptTag, PromptTag } from './prompt-tag'

function mono(id: string): MonoPromptTag {
  return { id, text: id, kind: PromptTagKind.Mono, translation: '', weight: '1', brackets: [], disabled: false }
}
function group(id: string, subTags: MonoPromptTag[], collapsed = false): GroupPromptTag {
  return { id, text: id, kind: PromptTagKind.Group, subTags, collapsed, disabled: false }
}

// Shared domain targets keep all ordering cases on the same drop contract.
const before = (id: string) => ({ type: 'tag' as const, id, after: false, groupId: null })
const after = (id: string) => ({ type: 'tag' as const, id, after: true, groupId: null })

describe('drag preview and commit ordering', () => {
  it('previews forward and backward moves without mutating the original editor', () => {
    const editor = [mono('a'), mono('b'), mono('c'), mono('d')]
    const forward = movePromptTags(editor, ['a'], after('c'))!
    expect(forward.map((tag) => tag.id)).toEqual(['b', 'c', 'a', 'd'])
    const backward = movePromptTags(editor, ['d'], before('b'))!
    expect(backward.map((tag) => tag.id)).toEqual(['a', 'd', 'b', 'c'])
    expect(editor.map((tag) => tag.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(forward[2]).toBe(editor[0])
  })

  it('keeps the original reference for adjacent and unchanged end drops', () => {
    const editor = [mono('a'), mono('b'), mono('c')]
    expect(movePromptTags(editor, ['a'], before('b'))).toBe(editor)
    expect(movePromptTags(editor, ['b'], after('a'))).toBe(editor)
    expect(movePromptTags(editor, ['c'], { type: 'canvas' })).toBe(editor)
  })

  it('moves multiple selected tags in canvas order rather than selection order', () => {
    const editor = [mono('a'), mono('b'), mono('c'), mono('d')]
    expect(movePromptTags(editor, ['c', 'a'], after('d'))!.map((tag) => tag.id)).toEqual(['b', 'd', 'a', 'c'])
  })

  it('moves an expanded or collapsed group as one unit and rejects nesting or self drops', () => {
    for (const collapsed of [false, true]) {
      const g = group('g', [mono('inside')], collapsed)
      const editor = [g, mono('a'), group('other', [mono('child')])]
      const result = movePromptTags(editor, ['g', 'inside'], after('a'))!
      expect(result.map((tag) => tag.id)).toEqual(['a', 'g', 'other'])
      expect(result[1]).toBe(g)
      expect(movePromptTags(editor, ['g'], before('inside'))).toBeNull()
      expect(movePromptTags(editor, ['g'], before('child'))).toBeNull()
      expect(movePromptTags(editor, ['g'], { type: 'group-body', id: 'other' })).toBeNull()
      expect(movePromptTags(editor, ['g'], { type: 'group', id: 'g', after: true })).toBeNull()
    }
  })

  it('moves across groups and preserves unrelated group identity and original arrays', () => {
    const a = mono('a')
    const first = group('first', [a, mono('b')])
    const second = group('second', [mono('c')])
    const untouched = group('untouched', [mono('d')])
    const editor = [first, second, untouched]
    const next = movePromptTags(editor, ['a'], { type: 'tag', id: 'c', after: true, groupId: 'second' }) as GroupPromptTag[]
    expect(next[0].subTags.map((tag) => tag.id)).toEqual(['b'])
    expect(next[1].subTags.map((tag) => tag.id)).toEqual(['c', 'a'])
    expect(next[2]).toBe(untouched)
    expect(first.subTags.map((tag) => tag.id)).toEqual(['a', 'b'])
    expect(second.subTags.map((tag) => tag.id)).toEqual(['c'])
    expect(next[1].subTags[1]).toBe(a)
  })

  it('inserts into an empty collapsed group and supports moving a child back to canvas', () => {
    const g = group('g', [], true)
    const a = mono('a')
    const inserted = movePromptTags([a, g], ['a'], { type: 'group-body', id: 'g' }) as GroupPromptTag[]
    expect(inserted[0].collapsed).toBe(false)
    expect(inserted[0].subTags).toEqual([a])
    expect(g.subTags).toEqual([])
    expect(g.collapsed).toBe(true)
    const removed = movePromptTags(inserted, ['a'], { type: 'canvas' })!
    expect(removed.map((tag) => tag.id)).toEqual(['g', 'a'])
    expect((removed[0] as GroupPromptTag).subTags).toEqual([])
  })

  it('rejects unsupported group members and missing targets', () => {
    const special: PromptTag = { id: 'special', text: 'special', kind: PromptTagKind.Special, disabled: false }
    const eol: PromptTag = { id: 'eol', kind: PromptTagKind.Eol, disabled: false }
    const g = group('g', [mono('inside')])
    const editor = [special, eol, g]
    for (const id of ['special', 'eol']) {
      expect(movePromptTags(editor, [id], { type: 'group-body', id: 'g' })).toBeNull()
      expect(movePromptTags(editor, [id], before('inside'))).toBeNull()
    }
    expect(movePromptTags(editor, [], before('inside'))).toBeNull()
    expect(movePromptTags(editor, ['absent'], before('inside'))).toBeNull()
    expect(movePromptTags(editor, ['inside'], before('absent'))).toBeNull()
  })

  it('allows LoRA into a group and treats group boundaries as top-level slots', () => {
    const lora: PromptTag = { id: 'lora', text: 'lora', kind: PromptTagKind.Lora, weight: '1', disabled: false }
    const g = group('g', [mono('child')])
    const editor = [lora, g]
    const inserted = movePromptTags(editor, ['lora'], { type: 'group-body', id: 'g' }) as GroupPromptTag[]
    expect(inserted[0].subTags.map((tag) => tag.id)).toEqual(['child', 'lora'])
    const afterGroup = movePromptTags(editor, ['lora'], { type: 'group', id: 'g', after: true })!
    expect(afterGroup.map((tag) => tag.id)).toEqual(['g', 'lora'])
  })

  it('keeps preview out of history and makes the committed drop one reversible edit', () => {
    const original = [mono('a'), mono('b'), mono('c')]
    const history = new EditorHistory<PromptTag[]>()
    movePromptTags(original, ['a'], after('b'))
    const final = movePromptTags(original, ['a'], after('c'))!
    expect(history.canUndo).toBe(false)
    history.commit(original)
    expect(history.undo(final)).toEqual(original)
    expect(history.redo(original)).toEqual(final)
    expect(history.undo(final)).toEqual(original)
    expect(history.undo(original)).toBeNull()
  })
})
