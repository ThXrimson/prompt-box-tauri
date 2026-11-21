import { describe, expect, it } from 'vitest'

import { matchTextPlus, pinyinIncludes, pinyinIncludesWithFirstLetter } from './pinyin'

describe('matchTextPlus', () => {
  it('matches the literal substring', () => {
    expect(matchTextPlus('hello world', 'world')).toBe(true)
    expect(matchTextPlus('hello world', 'planet')).toBe(false)
  })

  it('matches full pinyin of chinese text', () => {
    expect(matchTextPlus('绝区零伊芙琳', 'juequ')).toBe(true)
    expect(matchTextPlus('绝区零伊芙琳', 'yifulin')).toBe(true)
  })

  it('matches pinyin first letters', () => {
    expect(matchTextPlus('绝区零伊芙琳', 'jql')).toBe(true)
    expect(matchTextPlus('绝区零伊芙琳', 'jqlyfl')).toBe(true)
  })

  it('is case insensitive', () => {
    expect(matchTextPlus('Evelyn Chevalier', 'EVELYN')).toBe(true)
    expect(matchTextPlus('Evelyn Chevalier', 'evelyn')).toBe(true)
  })

  it('treats an empty query as a match', () => {
    expect(matchTextPlus('anything', '')).toBe(true)
    expect(matchTextPlus('', '')).toBe(true)
  })
})

describe('pinyin helpers', () => {
  it('reports true for an empty target', () => {
    expect(pinyinIncludes('绝区零', '')).toBe(true)
    expect(pinyinIncludesWithFirstLetter('绝区零', '')).toBe(true)
  })

  it('rejects unrelated pinyin', () => {
    expect(pinyinIncludes('绝区零', 'zzz')).toBe(false)
    expect(pinyinIncludesWithFirstLetter('绝区零', 'zzz')).toBe(false)
  })
})
