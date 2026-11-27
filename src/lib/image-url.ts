import { convertFileSrc } from '@tauri-apps/api/core'

export function getImageUrl(fileName: string): string {
  return convertFileSrc(fileName, 'image')
}

/** Grid/card URL; the backend generates and caches this PNG on first use. */
export function getThumbnailUrl(fileName: string, width = 480): string {
  return `${getImageUrl(fileName)}?w=${width}`
}
