import { describe, expect, it } from 'vitest'

import { EditorHistory } from './history'

describe('EditorHistory', () => {
  it('undoes and redoes a single commit', () => {
    const history = new EditorHistory<string[]>()
    history.commit(['a'])
    expect(history.canUndo).toBe(true)
    expect(history.canRedo).toBe(false)

    expect(history.undo(['a', 'b'])).toEqual(['a'])
    expect(history.canUndo).toBe(false)
    expect(history.canRedo).toBe(true)

    expect(history.redo(['a'])).toEqual(['a', 'b'])
    expect(history.canUndo).toBe(true)
    expect(history.canRedo).toBe(false)
  })

  it('returns null when the stack is empty', () => {
    const history = new EditorHistory<number>()
    expect(history.undo(1)).toBeNull()
    expect(history.redo(1)).toBeNull()
  })

  it('clears redo entries on commit', () => {
    const history = new EditorHistory<string[]>()
    history.commit(['a'])
    history.undo(['a', 'b'])
    expect(history.canRedo).toBe(true)

    history.commit(['a'])
    expect(history.canRedo).toBe(false)
    expect(history.undo(['a', 'c'])).toEqual(['a'])
  })

  it('keeps at most ten steps', () => {
    const history = new EditorHistory<number>()
    for (let index = 0; index < 15; index++) {
      history.commit(index)
    }
    let current = 15
    let steps = 0
    while (history.canUndo) {
      const previous = history.undo(current)
      if (previous === null) {
        break
      }
      current = previous
      steps++
    }
    expect(steps).toBe(10)
    expect(current).toBe(5)
  })

  it('stores deep copies instead of live references', () => {
    const history = new EditorHistory<{ value: number }>()
    const state = { value: 1 }
    history.commit(state)
    state.value = 99
    expect(history.undo({ value: 99 })).toEqual({ value: 1 })
  })

  it('resets both stacks', () => {
    const history = new EditorHistory<number>()
    history.commit(1)
    history.undo(2)
    history.reset()
    expect(history.canUndo).toBe(false)
    expect(history.canRedo).toBe(false)
  })
})
