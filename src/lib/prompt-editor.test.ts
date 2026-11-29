import { describe, expect, it } from 'vitest'

import { directionPatch } from './prompt-editor'
import { PromptTagKind, newId } from './prompt-tag'
import type { PromptTag } from './prompt-tag'

function tag(text: string): PromptTag {
  return {
    id: newId(),
    kind: PromptTagKind.Mono,
    text,
    translation: '',
    weight: '',
    brackets: [],
    disabled: false,
  }
}

describe('directionPatch', () => {
  it('only updates the requested direction', () => {
    const positive = [tag('positive')]
    const negative = [tag('negative')]

    const positivePatch = directionPatch('positive', [tag('next-positive')])
    expect('negative' in positivePatch).toBe(false)
    expect(positivePatch.positive).toHaveLength(1)

    const negativePatch = directionPatch('negative', [tag('next-negative')])
    expect('positive' in negativePatch).toBe(false)
    expect(negativePatch.negative).toHaveLength(1)

    expect(positivePatch.positive).not.toBe(negative)
    expect(negativePatch.negative).not.toBe(positive)
  })

  it('keeps both arrays independent when applied separately', () => {
    const sides = { positive: [tag('p')], negative: [tag('n')] }
    const nextPositive = [tag('p2')]
    const updated = { ...sides, ...directionPatch('positive', nextPositive) }

    expect(updated.positive).toEqual(nextPositive)
    expect(updated.positive).not.toBe(sides.positive)
    expect(updated.negative).toBe(sides.negative)
  })
})
