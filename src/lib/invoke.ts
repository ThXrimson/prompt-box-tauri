import { invoke } from '@tauri-apps/api/core'

import { ApiError } from './errors'

export async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args)
  } catch (error) {
    throw ApiError.from(error)
  }
}
