import { describe, expect, it } from 'vitest'

import { EditorHistory } from './history'
import {
  Bracket,
  PromptTagKind,
  editorToString,
  isGroupPromptTag,
  isMonoPromptTag,
  newId,
  normalizePromptTags,
} from './prompt-tag'
import type {
  EolPromptTag,
  GroupPromptTag,
  LoraPromptTag,
  MonoPromptTag,
  PromptTag,
  SpecialPromptTag,
  SubTagPromptTag,
} from './prompt-tag'
import {
  findSourceMatches,
  parseSource,
  replaceSourceMatches,
  serializeSource,
  serializeSourceFragment,
  sourceErrorAt,
  spliceSourceFragment,
} from './prompt-source'

function mono(text: string, extra: Partial<MonoPromptTag> = {}): MonoPromptTag {
  return {
    id: newId(),
    kind: PromptTagKind.Mono,
    text,
    translation: '',
    weight: '',
    brackets: [],
    disabled: false,
    ...extra,
  }
}

function lora(text: string, weight = '', disabled = false): LoraPromptTag {
  return { id: newId(), kind: PromptTagKind.Lora, text, weight, disabled }
}

function group(
  text: string,
  subTags: SubTagPromptTag[],
  extra: Partial<GroupPromptTag> = {},
): GroupPromptTag {
  return {
    id: newId(),
    kind: PromptTagKind.Group,
    text,
    subTags,
    disabled: false,
    collapsed: false,
    ...extra,
  }
}

function special(text: string, disabled = false): SpecialPromptTag {
  return { id: newId(), kind: PromptTagKind.Special, text, disabled }
}

function eol(disabled = false): EolPromptTag {
  return { id: newId(), kind: PromptTagKind.Eol, disabled }
}

function semantic(tags: PromptTag[]): unknown[] {
  return tags.map((tag) => {
    const copy = { ...tag, id: '' }
    if (isGroupPromptTag(tag)) {
      return { ...copy, subTags: semantic(tag.subTags) }
    }
    return copy
  })
}

describe('PTS round-trip', () => {
  it('parses and serializes the canonical example', () => {
    const source = `#!pts 1
# mode: positive

"1girl"
"cinematic lighting" w=1.2 b=round
lora "add_detail" w=0.8
"quality" off collapsed {
  "masterpiece" w=1 off
  "best quality" w=1.1 b=round
}
special "BREAK"
eol
"soft rim light" t="柔和轮廓光"
`
    const document = parseSource(source)
    expect(document.mode).toBe('positive')
    expect(serializeSource(document)).toBe(source)

    const groupTag = document.tags.find(isGroupPromptTag)
    expect(groupTag?.disabled).toBe(true)
    expect(groupTag?.collapsed).toBe(true)
    expect(groupTag?.subTags[0].disabled).toBe(true)
    expect(groupTag?.subTags[1].disabled).toBe(false)
  })

  it('preserves every tag field, weights, brackets and text escapes', () => {
    const tags: PromptTag[] = [
      mono('1girl'),
      mono('cinematic lighting', { weight: '1.2', brackets: [Bracket.Round] }),
      mono('legacy weighted', { weight: '1.35' }),
      mono('default explicit', { weight: '1' }),
      mono('no weight no brackets'),
      mono('mixed brackets', { weight: '1.4', brackets: [Bracket.Round, Bracket.Square] }),
      mono('repeated brackets', { brackets: [Bracket.Square, Bracket.Square] }),
      mono('a, b 【场景】 ~~not disabled~~ "quoted" \\ end'),
      mono('translated', { translation: 'line1\nline2' }),
      lora('add_detail', '0.8'),
      lora('explicit default', '1'),
      lora('no weight'),
      group('quality', [
        mono('masterpiece', { weight: '1', disabled: true }),
        mono('best quality', { weight: '1.1', brackets: [Bracket.Round] }),
      ]),
      group('disabled group', [mono('child')], { disabled: true }),
      group('collapsed group', [mono('child')], { collapsed: true, disabled: true }),
      group('empty group', []),
      special('BREAK'),
      special('disabled special', true),
      eol(),
      eol(true),
    ]
    const source = serializeSource({ version: 1, mode: 'negative', tags })
    const parsed = parseSource(source)
    expect(parsed.mode).toBe('negative')
    expect(semantic(parsed.tags)).toEqual(semantic(tags))
    expect(serializeSource(parsed)).toBe(source)
  })

  it('keeps empty weight distinct from an explicit w=1', () => {
    const document = parseSource('"explicit" w=1\n"empty"\n')
    expect(isMonoPromptTag(document.tags[0]) && document.tags[0].weight).toBe('1')
    expect(isMonoPromptTag(document.tags[1]) && document.tags[1].weight).toBe('')
    const canonical = serializeSource(document)
    expect(canonical).toContain('"explicit" w=1')
    expect(canonical).toContain('"empty"\n')
  })

  it('supports mode metadata and comment-only documents', () => {
    const document = parseSource('#!pts 1\n# mode: negative\n\n# no tags\n')
    expect(document.mode).toBe('negative')
    expect(document.tags).toHaveLength(0)
  })
})

describe('PTS parse errors', () => {
  function lineOf(source: string): number {
    try {
      parseSource(source)
    } catch (error) {
      return sourceErrorAt(error).line
    }
    throw new Error('expected parse to fail')
  }

  it('reports an unclosed group at its header line', () => {
    expect(lineOf('"g" {\n  "a"\n')).toBe(1)
  })

  it('rejects nested groups', () => {
    expect(lineOf('"g" {\n  "nested" {\n  }\n}')).toBe(2)
  })

  it('rejects special and eol inside groups', () => {
    expect(lineOf('"g" {\n  special "BREAK"\n}')).toBe(2)
    expect(lineOf('"g" {\n  eol\n}')).toBe(2)
  })

  it('rejects unknown and duplicate attributes', () => {
    expect(lineOf('"a" zzz=1')).toBe(1)
    expect(lineOf('"a" off off')).toBe(1)
    expect(lineOf('"a" w=1 w=2')).toBe(1)
  })

  it('rejects invalid weights, brackets and strings', () => {
    expect(lineOf('"a" w=abc')).toBe(1)
    expect(lineOf('"a" b=curly')).toBe(1)
    expect(lineOf('"a" b=')).toBe(1)
    expect(lineOf('"unterminated')).toBe(1)
  })

  it('rejects group-only and tag-only attributes', () => {
    expect(lineOf('"g" w=1 {')).toBe(1)
    expect(lineOf('"a" collapsed')).toBe(1)
    expect(lineOf('lora "x" b=round')).toBe(1)
    expect(lineOf('special "x" w=1')).toBe(1)
  })

  it('rejects unknown versions and modes', () => {
    expect(lineOf('#!pts 2\n"a"')).toBe(1)
    expect(lineOf('#!pts 1\n# mode: sideways')).toBe(2)
  })

  it('rejects stray group ends', () => {
    expect(lineOf('"a"\n}')).toBe(2)
  })
})

describe('collapsed persistence semantics', () => {
  it('defaults to expanded and round-trips an explicit true', () => {
    const plain = parseSource('"g" {\n}').tags[0]
    if (!isGroupPromptTag(plain)) {
      throw new Error('expected group')
    }
    expect(plain.collapsed).toBe(false)

    const collapsed = parseSource('"g" collapsed {\n}').tags[0]
    if (!isGroupPromptTag(collapsed)) {
      throw new Error('expected group')
    }
    expect(collapsed.collapsed).toBe(true)
    expect(serializeSource({ version: 1, mode: 'positive', tags: [collapsed] })).toContain(
      '"g" collapsed {',
    )
  })

  it('ignores collapsed in standard text', () => {
    const expanded = group('g', [mono('child')], { collapsed: false })
    const collapsed = group('g', [mono('child')], { collapsed: true })
    expect(editorToString([expanded], true, false, false)).toBe('child')
    expect(editorToString([collapsed], true, false, false)).toBe('child')
  })

  it('normalizes missing collapsed on old data', () => {
    const [legacy] = normalizePromptTags([
      {
        id: 'g',
        kind: PromptTagKind.Group,
        text: 'old',
        disabled: false,
        subTags: [{ id: 'm', kind: PromptTagKind.Mono, text: 'child', weight: '' }],
      },
    ])
    if (!isGroupPromptTag(legacy)) {
      throw new Error('expected group')
    }
    expect(legacy.collapsed).toBe(false)
    const child = legacy.subTags[0]
    expect(isMonoPromptTag(child) ? child.translation : '').toBe('')
  })
})

describe('source fragment paste', () => {
  const fragment = serializeSourceFragment([mono('inserted')])

  it('inserts at the caret when nothing is selected', () => {
    const source = '"a"\n"c"\n'
    const start = source.indexOf('"c"')
    const result = spliceSourceFragment(source, start, start, fragment)
    expect(result.text).toBe('"a"\n"inserted"\n"c"\n')
    expect(result.caret).toBe(start + fragment.length)

    const atEnd = spliceSourceFragment(source, source.length, source.length, fragment)
    expect(atEnd.text).toBe(`${source}"inserted"\n`)
  })

  it('replaces the selected text when a range is selected', () => {
    const source = '"a"\n"old"\n"b"\n'
    const start = source.indexOf('"old"')
    const selected = '"old"\n'
    const result = spliceSourceFragment(source, start, start + selected.length, fragment)
    expect(result.text).toBe('"a"\n"inserted"\n"b"\n')
    expect(result.caret).toBe(start + fragment.length)
  })

  it('does not leave a blank line when inserting at the end of a line', () => {
    const source = '"a"\n"c"\n'
    const atLineEnd = source.indexOf('"c"') + '"c"'.length
    const result = spliceSourceFragment(source, atLineEnd, atLineEnd, fragment)
    expect(result.text).toBe('"a"\n"c"\n"inserted"\n')

    const selected = spliceSourceFragment(
      source,
      source.indexOf('"c"'),
      atLineEnd,
      fragment,
    )
    expect(selected.text).toBe('"a"\n"inserted"\n')
  })

  it('keeps existing blank lines when inserting at the start of an empty line', () => {
    const source = '"a"\n\n"c"\n'
    const start = source.indexOf('\n\n') + 1
    const result = spliceSourceFragment(source, start, start, fragment)
    expect(result.text).toBe('"a"\n"inserted"\n\n"c"\n')
  })

  it('breaks the line when the caret sits in the middle of a line', () => {
    const source = '"a"\n"c"\n'
    const start = source.indexOf('"c"') + 1
    const result = spliceSourceFragment(source, start, start, fragment)
    expect(result.text).toBe('"a"\n"\n"inserted"\nc"\n')
  })
})

describe('source search', () => {
  it('finds every case-insensitive match', () => {
    expect(findSourceMatches('"A"\nlora "aB"\n// ab', 'a')).toEqual([1, 7, 10, 17])
  })

  it('does not overlap matches and ignores empty queries', () => {
    expect(findSourceMatches('aaaa', 'aa')).toEqual([0, 2])
    expect(findSourceMatches('aaaa', '')).toEqual([])
    expect(findSourceMatches('aaaa', 'b')).toEqual([])
  })

  it('replaces every match in one pass', () => {
    const source = 'a-b-a\na'
    const matches = findSourceMatches(source, 'a')
    expect(matches).toEqual([0, 4, 6])
    expect(replaceSourceMatches(source, matches, 1, 'X')).toBe('X-b-X\nX')
    expect(replaceSourceMatches(source, matches, 1, '')).toBe('-b-\n')
  })
})

describe('source apply history', () => {
  it('records one undo step and can redo the applied source', () => {
    const before: PromptTag[] = [mono('before')]
    const history = new EditorHistory<PromptTag[]>()
    history.commit(before)

    const applied = parseSource(
      serializeSource({ version: 1, mode: 'positive', tags: [mono('after')] }),
    ).tags
    const undone = history.undo(applied)
    expect(undone).not.toBeNull()
    expect(semantic(undone as PromptTag[])).toEqual(semantic(before))
    expect(history.canRedo).toBe(true)

    const redone = history.redo(undone as PromptTag[])
    expect(redone).not.toBeNull()
    expect(semantic(redone as PromptTag[])).toEqual(semantic(applied))
    expect(history.canRedo).toBe(false)
  })
})
