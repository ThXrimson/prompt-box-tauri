import { afterEach, describe, expect, it, vi } from 'vitest'

import { textMenuActions } from './text-context-menu'
import { copyText, readClipboardText } from '@/lib/clipboard'

vi.mock('@/lib/clipboard', () => ({ copyText: vi.fn(), readClipboardText: vi.fn() }))
vi.mock('sonner', () => ({ toast: { warning: vi.fn() } }))

function control(value: string, start: number, end: number, readOnly = false) {
  const input = document.createElement('textarea')
  input.value = value
  input.readOnly = readOnly
  document.body.append(input)
  input.setSelectionRange(start, end)
  return input
}

async function action(input: HTMLTextAreaElement, label: string) {
  textMenuActions(input).find(item => item.label === label)!.run()
  await Promise.resolve()
  await Promise.resolve()
}

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('text context actions', () => {
  it('copies only the selected text and leaves the value unchanged', async () => {
    document.queryCommandEnabled = vi.fn(() => false)
    const input = control('alpha bravo charlie', 6, 11)
    await action(input, '复制')
    expect(copyText).toHaveBeenCalledWith('bravo')
    expect(input.value).toBe('alpha bravo charlie')
  })

  it('pastes over the selection and emits an input event for controlled fields', async () => {
    document.queryCommandEnabled = vi.fn(() => false)
    document.execCommand = vi.fn(() => false)
    vi.mocked(readClipboardText).mockResolvedValue('new')
    const input = control('alpha bravo charlie', 6, 11)
    const update = vi.fn()
    input.addEventListener('input', update)
    await action(input, '粘贴')
    expect(input.value).toBe('alpha new charlie')
    expect(update).toHaveBeenCalledOnce()
  })

  it('cuts only after copying succeeds', async () => {
    document.queryCommandEnabled = vi.fn(() => false)
    document.execCommand = vi.fn(() => false)
    const input = control('alpha bravo', 6, 11)
    vi.mocked(copyText).mockResolvedValue(false)
    await action(input, '剪切')
    expect(input.value).toBe('alpha bravo')
    vi.mocked(copyText).mockResolvedValue(true)
    await action(input, '剪切')
    expect(input.value).toBe('alpha ')
  })

  it('disables modifications for read-only text but still permits copy and select-all', async () => {
    const input = control('alpha bravo', 0, 5, true)
    const actions = textMenuActions(input)
    expect(actions.filter(item => ['剪切', '粘贴', '撤销', '重做'].includes(item.label)).every(item => item.disabled)).toBe(true)
    expect(actions.find(item => item.label === '复制')!.disabled).toBe(false)
    await action(input, '全选')
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe(input.value.length)
  })

  it('disables selection actions when no text is selected', () => {
    document.queryCommandEnabled = vi.fn(() => false)
    const input = control('alpha', 2, 2)
    const actions = textMenuActions(input)
    expect(actions.find(item => item.label === '复制')!.disabled).toBe(true)
    expect(actions.find(item => item.label === '剪切')!.disabled).toBe(true)
    expect(actions.find(item => item.label === '粘贴')!.disabled).toBe(false)
  })

  it('does not paste into a detached or newly read-only control', async () => {
    document.queryCommandEnabled = vi.fn(() => false)
    for (const mode of ['detached', 'read-only']) {
      const pending = Promise.withResolvers<string | null>()
      vi.mocked(readClipboardText).mockReturnValue(pending.promise)
      const input = control('alpha bravo', 6, 11)
      textMenuActions(input).find(item => item.label === '粘贴')!.run()
      if (mode === 'detached') input.remove()
      else input.readOnly = true
      pending.resolve('new')
      await pending.promise
      await Promise.resolve()
      expect(input.value).toBe('alpha bravo')
    }
  })

  it('does not overwrite edits made while clipboard reading is pending', async () => {
    document.queryCommandEnabled = vi.fn(() => false)
    const pending = Promise.withResolvers<string | null>()
    vi.mocked(readClipboardText).mockReturnValue(pending.promise)
    const input = control('alpha bravo', 6, 11)
    const actions = textMenuActions(input)
    actions.find(item => item.label === '粘贴')!.run()
    input.value = 'changed while reading'
    pending.resolve('new')
    await pending.promise
    await Promise.resolve()
    expect(input.value).toBe('changed while reading')
  })
})
