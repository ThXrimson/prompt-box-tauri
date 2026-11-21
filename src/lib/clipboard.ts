import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { toast } from 'sonner'

export async function copyText(text: string): Promise<boolean> {
  try {
    await writeText(text)
    toast.success('已复制到剪贴板')
    return true
  } catch {
    toast.warning('复制失败，请重试')
    return false
  }
}
