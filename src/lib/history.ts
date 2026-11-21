import { useReducer, useRef } from 'react'

export const HISTORY_CAPACITY = 10

/**
 * Pure undo/redo stack. `commit` records the value *before* a change; `undo`
 * and `redo` take the current value and return the value that should replace
 * it (or `null` when the stack is empty).
 */
export class EditorHistory<T> {
  private past: T[] = []
  private future: T[] = []
  private readonly capacity: number

  constructor(capacity: number = HISTORY_CAPACITY) {
    this.capacity = capacity
  }

  get canUndo(): boolean {
    return this.past.length > 0
  }

  get canRedo(): boolean {
    return this.future.length > 0
  }

  commit(current: T): void {
    this.past.push(structuredClone(current))
    if (this.past.length > this.capacity) {
      this.past.shift()
    }
    this.future = []
  }

  undo(current: T): T | null {
    if (this.past.length === 0) {
      return null
    }
    this.future.push(structuredClone(current))
    if (this.future.length > this.capacity) {
      this.future.shift()
    }
    return this.past.pop() as T
  }

  redo(current: T): T | null {
    if (this.future.length === 0) {
      return null
    }
    this.past.push(structuredClone(current))
    if (this.past.length > this.capacity) {
      this.past.shift()
    }
    return this.future.pop() as T
  }

  reset(): void {
    this.past = []
    this.future = []
  }
}

export interface EditorHistoryHandle<T> {
  commit: () => void
  undo: () => T | null
  redo: () => T | null
  reset: () => void
  canUndo: boolean
  canRedo: boolean
}

export function useEditorHistory<T>(value: T): EditorHistoryHandle<T> {
  const historyRef = useRef<EditorHistory<T> | null>(null)
  if (historyRef.current === null) {
    historyRef.current = new EditorHistory<T>()
  }
  const history = historyRef.current
  const valueRef = useRef(value)
  valueRef.current = value
  const [, bump] = useReducer((tick: number) => tick + 1, 0)

  return {
    commit: () => {
      history.commit(valueRef.current)
      bump()
    },
    undo: () => {
      const next = history.undo(valueRef.current)
      bump()
      return next
    },
    redo: () => {
      const next = history.redo(valueRef.current)
      bump()
      return next
    },
    reset: () => {
      history.reset()
      bump()
    },
    canUndo: history.canUndo,
    canRedo: history.canRedo,
  }
}
