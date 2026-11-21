import { open as openDialog } from '@tauri-apps/plugin-dialog'
import { toast } from 'sonner'

import { useDataStore } from '@/store/data'

/** Opens a directory picker and switches the app to it. Returns true on success. */
export async function pickDataDir(): Promise<boolean> {
  const selected = await openDialog({ directory: true, multiple: false })
  if (typeof selected !== 'string') {
    return false
  }
  try {
    await useDataStore.getState().setDataDir(selected)
    const { prompts, tags, workspaces } = useDataStore.getState()
    toast.success(
      `已切换数据目录（${prompts.length} 个提示词 / ${tags.length} 个标签 / ${workspaces.length} 个工作区）`,
    )
    return true
  } catch {
    toast.error('该目录不包含有效的 prompt-box 数据')
    return false
  }
}
