import { convertFileSrc } from '@tauri-apps/api/core'

export function getImageUrl(fileName: string): string {
  return convertFileSrc(fileName, 'image')
}
