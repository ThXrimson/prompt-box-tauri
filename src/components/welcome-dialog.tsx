import { FolderOpen, LibraryBig } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { pickDataDir } from '@/lib/pick-data-dir'
import { useDataStore } from '@/store/data'

export function WelcomeDialog() {
  const firstRun = useDataStore((state) => state.firstRun)
  const resetDataDir = useDataStore((state) => state.useDefaultDataDir)
  const [dismissed, setDismissed] = useState(false)

  const open = firstRun && !dismissed

  return (
    <Dialog open={open} onOpenChange={(next) => !next && setDismissed(true)}>
      <DialogContent showCloseButton={false} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>欢迎使用 Prompt Box</DialogTitle>
          <DialogDescription>选择旧版 prompt-box 的 data 目录即可直接沿用全部数据</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void (async () => {
                try {
                  await resetDataDir()
                  setDismissed(true)
                  toast.success('已创建空数据库')
                } catch {
                  toast.error('初始化数据目录失败')
                }
              })()
            }}
          >
            <LibraryBig />
            使用空库
          </Button>
          <Button
            size="sm"
            onClick={() => {
              void (async () => {
                if (await pickDataDir()) {
                  setDismissed(true)
                }
              })()
            }}
          >
            <FolderOpen />
            选择数据目录
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
