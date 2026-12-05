import { describe, expect, it } from 'vitest'

import {
  Bracket,
  PromptTagKind,
  addBrackets,
  addWeight,
  addWeightString,
  clearBrackets,
  clearWeight,
  editorToString,
  isGroupPromptTag,
  isMonoPromptTag,
  isSpecialPromptTag,
  normalizePromptTags,
  promptTagToString,
  selectedTagsToString,
  stringToEditor,
  stringToLoraPromptTag,
  stringToMonoPromptTag,
  weightIsDefault,
} from './prompt-tag'
import type { PromptTag } from './prompt-tag'

describe('stringToMonoPromptTag', () => {
  it('parses repeated brackets and weights', () => {
    const tag = stringToMonoPromptTag('[[cat:1.2]]')
    expect(tag.kind).toBe(PromptTagKind.Mono)
    expect(tag.brackets).toEqual([Bracket.Square, Bracket.Square])
    expect(tag.weight).toBe('1.2')
    expect(tag.text).toBe('cat')
    expect(promptTagToString(tag)).toBe('[[cat:1.2]]')
  })

  it('keeps a trailing colon that is not a weight', () => {
    const tag = stringToMonoPromptTag('cat:')
    expect(tag.weight).toBe('')
    expect(tag.text).toBe('cat:')
    expect(promptTagToString(tag)).toBe('cat:')
  })

  it('drops the default weight when stringifying', () => {
    const tag = stringToMonoPromptTag('(cat:1)')
    expect(tag.weight).toBe('1')
    expect(promptTagToString(tag)).toBe('(cat)')
    expect(promptTagToString(tag, true, false)).toBe('(cat:1)')
  })
})

describe('stringToLoraPromptTag', () => {
  it('parses lora weights', () => {
    const tag = stringToLoraPromptTag('<lora:style:0.8>')
    expect(tag?.kind).toBe(PromptTagKind.Lora)
    expect(tag?.text).toBe('style')
    expect(tag?.weight).toBe('0.8')
    expect(tag && promptTagToString(tag)).toBe('<lora:style:0.8>')
  })

  it('rejects non lora strings', () => {
    expect(stringToLoraPromptTag('style')).toBeUndefined()
  })

  it('keeps a weightless lora name with colons', () => {
    const tag = stringToLoraPromptTag('<lora:foo:bar>')
    expect(tag?.text).toBe('foo:bar')
    expect(tag?.weight).toBe('')
  })
})

describe('groups', () => {
  it('round-trips a group', () => {
    const editor = stringToEditor('【场景】cat, dog【/】')
    expect(editor).toHaveLength(1)
    const group = editor[0]
    expect(isGroupPromptTag(group)).toBe(true)
    if (!isGroupPromptTag(group)) {
      throw new Error('expected group')
    }
    expect(group.text).toBe('场景')
    expect(group.collapsed).toBe(false)
    expect(group.subTags.map((sub) => sub.text)).toEqual(['cat', 'dog'])
    expect(editorToString(editor)).toBe('【场景】cat, dog【/】')
    expect(editorToString(editor, true, false, false)).toBe('cat, dog')
  })

  it('round-trips a disabled group', () => {
    const editor = stringToEditor('~~【场景】cat, dog【/】~~')
    expect(editor).toHaveLength(1)
    const group = editor[0]
    if (!isGroupPromptTag(group)) {
      throw new Error('expected group')
    }
    expect(group.disabled).toBe(true)
    expect(group.subTags.every((sub) => sub.disabled)).toBe(true)
    expect(editorToString(editor, false)).toBe('~~【场景】~~cat~~, ~~dog~~【/】~~')
    expect(editorToString(editor, true)).toBe('')
  })
})

describe('selectedTagsToString', () => {
  it('copies only the selected tag', () => {
    const editor = stringToEditor('cat, dog')
    expect(selectedTagsToString(editor, [editor[0].id])).toBe('cat')
  })

  it('expands a selected group to its child tags', () => {
    const editor = stringToEditor('【场景】cat, dog【/】')
    expect(selectedTagsToString(editor, [editor[0].id])).toBe('cat, dog')
  })

  it('keeps editor order and deduplicates a group with one of its children', () => {
    const editor = stringToEditor('cat, 【场景】dog, bird【/】, eel')
    const group = editor[1]
    if (!isGroupPromptTag(group)) {
      throw new Error('expected group')
    }
    expect(
      selectedTagsToString(editor, [editor[2].id, group.id, group.subTags[0].id]),
    ).toBe('dog, bird, eel')
    expect(selectedTagsToString(editor, [group.subTags[1].id])).toBe('bird')
  })
})

describe('disabled tags', () => {
  it('round-trips the disable marker', () => {
    const editor = stringToEditor('~~cat~~, dog')
    expect(editor).toHaveLength(2)
    expect(editor[0].disabled).toBe(true)
    expect(editor[1].disabled).toBe(false)
    expect(editorToString(editor, false)).toBe('~~cat~~, dog')
    expect(editorToString(editor, true)).toBe('dog')
  })
})

describe('special tags', () => {
  it('splits special words out of the stream', () => {
    const editor = stringToEditor('a BREAK b', ['BREAK'])
    expect(editor.map((tag) => tag.kind)).toEqual([
      PromptTagKind.Mono,
      PromptTagKind.Special,
      PromptTagKind.Mono,
    ])
    expect(editor.filter(isSpecialPromptTag)).toHaveLength(1)
    expect(editorToString(editor, true, false, true)).toBe('a BREAK\nb')
  })
})

describe('eol tags', () => {
  it('splits newlines into eol tags and keeps the legacy separator', () => {
    const editor = stringToEditor('a\nb')
    expect(editor.map((tag) => tag.kind)).toEqual([
      PromptTagKind.Mono,
      PromptTagKind.Eol,
      PromptTagKind.Mono,
    ])
    expect(editorToString(editor)).toBe('a, \nb')
  })
})

describe('weights and brackets', () => {
  it('adds weight and a round bracket to a bare tag', () => {
    const tag = stringToMonoPromptTag('cat')
    const weighted = addWeight(tag)
    expect(isMonoPromptTag(weighted)).toBe(true)
    if (!isMonoPromptTag(weighted)) {
      throw new Error('expected mono')
    }
    expect(weighted.weight).toBe('1.1')
    expect(weighted.brackets).toEqual([Bracket.Round])
    expect(promptTagToString(weighted)).toBe('(cat:1.1)')
  })

  it('treats an empty weight as default', () => {
    expect(weightIsDefault('')).toBe(true)
    expect(weightIsDefault('1')).toBe(true)
    expect(weightIsDefault('1.0')).toBe(true)
    expect(weightIsDefault('1.2')).toBe(false)
  })

  it('formats weight deltas without trailing zeros', () => {
    expect(addWeightString('', 0.1)).toBe('1.1')
    expect(addWeightString('1', 0.2)).toBe('1.2')
    expect(addWeightString('2', 0)).toBe('2')
    expect(addWeightString('not-a-number', 0.1)).toBe('1.1')
  })

  it('resets weight but keeps brackets', () => {
    const tag = stringToMonoPromptTag('(cat:1.4)')
    const cleared = clearWeight(tag)
    if (!isMonoPromptTag(cleared)) {
      throw new Error('expected mono')
    }
    expect(cleared.weight).toBe('')
    expect(cleared.brackets).toEqual([Bracket.Round])
    expect(promptTagToString(cleared)).toBe('(cat)')
  })

  it('prepends brackets', () => {
    const tag = stringToMonoPromptTag('cat')
    const bracketed = addBrackets(tag, Bracket.Square)
    if (!isMonoPromptTag(bracketed)) {
      throw new Error('expected mono')
    }
    expect(bracketed.brackets).toEqual([Bracket.Square])
    expect(promptTagToString(bracketed)).toBe('[cat]')
  })

  it('clears brackets and weight together', () => {
    const tag = stringToMonoPromptTag('[cat:1.5]')
    const cleared = clearBrackets(tag)
    if (!isMonoPromptTag(cleared)) {
      throw new Error('expected mono')
    }
    expect(cleared.brackets).toEqual([])
    expect(cleared.weight).toBe('')
  })

  it('applies weight and bracket changes to every group member', () => {
    const editor = stringToEditor('【g】cat, dog【/】')
    const group = editor[0]
    const weighted = addWeight(group)
    if (!isGroupPromptTag(weighted)) {
      throw new Error('expected group')
    }
    expect(weighted.subTags.map((sub) => sub.weight)).toEqual(['1.1', '1.1'])
    const cleared = clearBrackets(weighted)
    if (!isGroupPromptTag(cleared)) {
      throw new Error('expected group')
    }
    expect(cleared.subTags.map((sub) => (isMonoPromptTag(sub) ? sub.brackets : null))).toEqual([
      [],
      [],
    ])
  })
})

describe('mixed brackets', () => {
  it('closes mixed brackets from the inside out', () => {
    const tag = stringToMonoPromptTag('cat')
    const mixed = addBrackets(tag, Bracket.Square, Bracket.Round)
    expect(promptTagToString(mixed)).toBe('[(cat)]')
    const reverse = addBrackets(tag, Bracket.Round, Bracket.Square)
    expect(promptTagToString(reverse)).toBe('([cat])')
  })

  it('round-trips mixed bracket serialization', () => {
    const tag = stringToMonoPromptTag('cat')
    const mixed = addBrackets(tag, Bracket.Round, Bracket.Square)
    const parsed = stringToMonoPromptTag(promptTagToString(mixed))
    expect(parsed.brackets).toEqual([Bracket.Round, Bracket.Square])
  })
})

describe('normalizePromptTags', () => {
  it('defaults a legacy group to expanded', () => {
    const [group] = normalizePromptTags([
      {
        id: 'g',
        kind: PromptTagKind.Group,
        text: 'quality',
        disabled: false,
        subTags: [
          {
            id: 'm',
            kind: PromptTagKind.Mono,
            text: 'masterpiece',
            translation: '',
            weight: '',
            brackets: [],
            disabled: false,
          },
        ],
      },
    ])
    if (!isGroupPromptTag(group)) {
      throw new Error('expected group')
    }
    expect(group.collapsed).toBe(false)
    expect(group.subTags).toHaveLength(1)
  })

  it('keeps an explicit collapsed flag', () => {
    const [group] = normalizePromptTags([
      {
        id: 'g',
        kind: PromptTagKind.Group,
        text: 'quality',
        disabled: true,
        collapsed: true,
        subTags: [],
      },
    ])
    if (!isGroupPromptTag(group)) {
      throw new Error('expected group')
    }
    expect(group.collapsed).toBe(true)
    expect(group.disabled).toBe(true)
  })
})

describe('standard text export', () => {
  it('drops disabled items and never writes group markers or disable markers', () => {
    const editor: PromptTag[] = [
      stringToMonoPromptTag('alpha'),
      { ...stringToMonoPromptTag('disabled-top'), disabled: true },
      {
        id: 'g',
        kind: PromptTagKind.Group,
        text: 'GROUPNAME',
        disabled: false,
        collapsed: true,
        subTags: [
          { ...stringToMonoPromptTag('gamma'), id: 'g1' },
          { ...stringToMonoPromptTag('disabled-child'), id: 'g2', disabled: true },
        ],
      },
      {
        id: 'h',
        kind: PromptTagKind.Group,
        text: 'dropped-group',
        disabled: true,
        collapsed: false,
        subTags: [{ ...stringToMonoPromptTag('dropped-child'), id: 'h1' }],
      },
    ]
    const text = editorToString(editor, true, false, false)
    expect(text).not.toContain('~~')
    expect(text).not.toContain('【')
    expect(text).not.toContain('GROUPNAME')
    expect(text).not.toContain('disabled-top')
    expect(text).not.toContain('disabled-child')
    expect(text).not.toContain('dropped-child')
    expect(text).toContain('alpha')
    expect(text).toContain('gamma')
  })
})

describe('editorToString', () => {
  it('drops lora tags on request', () => {
    const editor = stringToEditor('cat, <lora:style:0.7>')
    expect(editorToString(editor, true, false, false)).toBe('cat, <lora:style:0.7>')
    expect(editorToString(editor, true, true, false)).toBe('cat')
  })

  it('keeps the original separator style without group pattern', () => {
    const editor = stringToEditor('cat, dog')
    expect(editorToString(editor, true, false, false)).toBe('cat, dog')
  })
})
