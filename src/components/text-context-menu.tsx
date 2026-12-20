import { useEffect } from 'react'
import type { RefObject } from 'react'
import { toast } from 'sonner'

import { useContextMenuHost } from '@/components/app-context-menu'
import type { ContextMenuAction } from '@/components/app-context-menu'
import { copyText, readClipboardText } from '@/lib/clipboard'

export type TextControl = HTMLInputElement | HTMLTextAreaElement
interface TextHistory {
  replace: (value: string) => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
}
const histories = new WeakMap<TextControl, TextHistory>()

/** Connects editors with domain history instead of the browser's editing history. */
export function useTextEditingHistory(ref: RefObject<HTMLTextAreaElement | null>, history: TextHistory) {
  useEffect(() => {
    const control = ref.current
    if (!control) return
    histories.set(control, history)
    return () => { histories.delete(control) }
  }, [ref, history])
}

export function textMenuActions(control: TextControl): ContextMenuAction[] {
  const start = control.selectionStart ?? 0
  const end = control.selectionEnd ?? start
  const value = control.value
  const writable = !control.readOnly && !control.disabled
  const history = histories.get(control)
  const restore = () => {
    control.focus({ preventScroll: true })
    control.setSelectionRange(start, end)
  }
  const replace = (text: string) => {
    if (!control.isConnected || control.readOnly || control.disabled) return
    if (control.value !== value) {
      toast.warning('文本已改变，请重新选择后操作')
      return
    }
    restore()
    const top = control.scrollTop
    const left = control.scrollLeft
    const next = value.slice(0, start) + text + value.slice(end)
    if (history) history.replace(next)
    else {
      // Native editing preserves browser undo and dispatches input to controlled React fields.
      const edited = document.execCommand('insertText', false, text)
      if (!edited) {
        const prototype = control instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
        Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(control, next)
        control.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: text ? 'insertText' : 'deleteContentBackward', data: text }))
      }
    }
    requestAnimationFrame(() => {
      if (!control.isConnected) return
      control.setSelectionRange(start + text.length, start + text.length)
      control.scrollTop = top
      control.scrollLeft = left
    })
  }
  const undoEnabled = writable && (history ? history.canUndo : document.queryCommandEnabled('undo'))
  const redoEnabled = writable && (history ? history.canRedo : document.queryCommandEnabled('redo'))
  return [
    { label: '撤销', shortcut: 'Ctrl+Z', disabled: !undoEnabled, run: () => { restore(); if (history) history.undo(); else document.execCommand('undo') } },
    { label: '重做', shortcut: 'Ctrl+Y', disabled: !redoEnabled, run: () => { restore(); if (history) history.redo(); else document.execCommand('redo') } },
    { label: '剪切', shortcut: 'Ctrl+X', separator: true, disabled: !writable || start === end, run: () => { void copyText(value.slice(start, end)).then(ok => { if (ok) replace('') }) } },
    { label: '复制', shortcut: 'Ctrl+C', disabled: start === end, run: () => { void copyText(value.slice(start, end)) } },
    { label: '粘贴', shortcut: 'Ctrl+V', disabled: !writable, run: () => { void readClipboardText().then(text => { if (text !== null) replace(text) }) } },
    { label: '全选', shortcut: 'Ctrl+A', separator: true, disabled: value.length === 0, run: () => { control.focus({ preventScroll: true }); control.select() } },
  ]
}

export function TextContextMenuHost() {
  const show = useContextMenuHost()
  useEffect(() => {
    const findControl = (target: EventTarget | null) => {
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return null
      if (target.disabled || target.selectionStart === null || (target instanceof HTMLInputElement && target.type === 'password')) return null
      return target
    }
    const preserveSelection = (event: PointerEvent) => {
      const control = findControl(event.target)
      if (!control) return
      if (event.button === 2 && control.selectionStart !== control.selectionEnd) event.preventDefault()
    }
    const open = (event: MouseEvent) => {
      const control = findControl(event.target)
      if (!control) return
      event.preventDefault()
      control.focus({ preventScroll: true })
      show({ x: event.clientX, y: event.clientY, target: control, label: '文本编辑', actions: textMenuActions(control), preserveFocus: true })
    }
    const keyboard = (event: KeyboardEvent) => {
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
      const control = findControl(event.target)
      if (!control) return
      event.preventDefault()
      const rect = control.getBoundingClientRect()
      show({ x: rect.left, y: rect.bottom, target: control, label: '文本编辑', actions: textMenuActions(control), preserveFocus: true })
    }
    document.addEventListener('pointerdown', preserveSelection, true)
    document.addEventListener('contextmenu', open)
    document.addEventListener('keydown', keyboard)
    return () => {
      document.removeEventListener('pointerdown', preserveSelection, true)
      document.removeEventListener('contextmenu', open)
      document.removeEventListener('keydown', keyboard)
    }
  }, [show])
  return null
}
