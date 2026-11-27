import { describe, expect, it } from 'vitest'

import { parseWebuiParameters, splitSettings } from './webui-metadata'

describe('parseWebuiParameters', () => {
  it('parses prompts and settings including quoted lora hashes', () => {
    const text = [
      'masterpiece, 1girl,',
      'soft light',
      'Negative prompt: bad hands,',
      'lowres',
      'Steps: 28, Sampler: DPM++ 2M Karras, CFG scale: 7, Seed: 123, Size: 832x1216, Model hash: abc, Model: test, Lora hashes: "a: 111, b: 222"',
    ].join('\n')

    const parsed = parseWebuiParameters(text)

    expect(parsed).not.toBeNull()
    expect(parsed?.positive).toBe('masterpiece, 1girl,\nsoft light')
    expect(parsed?.negative).toBe('bad hands,\nlowres')
    expect(parsed?.settings).toHaveLength(8)
    expect(parsed?.settings[0]).toEqual({ key: 'Steps', value: '28' })
    expect(parsed?.settings[7]).toEqual({
      key: 'Lora hashes',
      value: '"a: 111, b: 222"',
    })
  })

  it('handles a missing negative prompt', () => {
    const parsed = parseWebuiParameters('a prompt\nSteps: 20, Seed: 1')
    expect(parsed?.positive).toBe('a prompt')
    expect(parsed?.negative).toBe('')
    expect(parsed?.settings).toHaveLength(2)
  })

  it('handles prompts without a settings line', () => {
    const parsed = parseWebuiParameters('just a prompt\nNegative prompt: lowres')
    expect(parsed?.positive).toBe('just a prompt')
    expect(parsed?.negative).toBe('lowres')
    expect(parsed?.settings).toEqual([])
  })

  it('handles a settings-only chunk', () => {
    const parsed = parseWebuiParameters('Steps: 20, Seed: 1')
    expect(parsed?.positive).toBe('')
    expect(parsed?.settings).toHaveLength(2)
  })

  it('returns null for empty input', () => {
    expect(parseWebuiParameters('  \n')).toBeNull()
  })
})

describe('splitSettings', () => {
  it('keeps commas inside parentheses', () => {
    expect(splitSettings('Steps: 20, Styles: (a, b), Seed: 1')).toEqual([
      { key: 'Steps', value: '20' },
      { key: 'Styles', value: '(a, b)' },
      { key: 'Seed', value: '1' },
    ])
  })
})
