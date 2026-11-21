import { create } from 'zustand'

export interface ConfirmOptions {
  title: string
  description?: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
}

export interface PromptOptions {
  title: string
  description?: string
  defaultValue?: string
  placeholder?: string
  confirmText?: string
}

interface ConfirmRequest {
  options: ConfirmOptions
  resolve: (value: boolean) => void
}

interface PromptRequest {
  options: PromptOptions
  resolve: (value: string | null) => void
}

interface DialogState {
  confirmRequest: ConfirmRequest | null
  promptRequest: PromptRequest | null
  openConfirm: (request: ConfirmRequest) => void
  settleConfirm: (value: boolean) => void
  openPrompt: (request: PromptRequest) => void
  settlePrompt: (value: string | null) => void
}

export const useDialogStore = create<DialogState>((set, get) => ({
  confirmRequest: null,
  promptRequest: null,
  openConfirm: (request) => {
    get().confirmRequest?.resolve(false)
    set({ confirmRequest: request })
  },
  settleConfirm: (value) => {
    const request = get().confirmRequest
    set({ confirmRequest: null })
    request?.resolve(value)
  },
  openPrompt: (request) => {
    get().promptRequest?.resolve(null)
    set({ promptRequest: request })
  },
  settlePrompt: (value) => {
    const request = get().promptRequest
    set({ promptRequest: null })
    request?.resolve(value)
  },
}))

export function confirm(options: ConfirmOptions): Promise<boolean> {
  const { promise, resolve } = Promise.withResolvers<boolean>()
  useDialogStore.getState().openConfirm({ options, resolve })
  return promise
}

export function prompt(options: PromptOptions): Promise<string | null> {
  const { promise, resolve } = Promise.withResolvers<string | null>()
  useDialogStore.getState().openPrompt({ options, resolve })
  return promise
}
