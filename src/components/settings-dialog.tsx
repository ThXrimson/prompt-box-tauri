import { FolderOpen, RotateCcw, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'

import { AppearanceSettings } from '@/components/appearance-settings'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { confirm } from '@/store/dialog'
import { pickDataDir } from '@/lib/pick-data-dir'
import { useDataStore } from '@/store/data'

export function SettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const dataDir = useDataStore((state) => state.dataDir)
  const dataDirOverride = useDataStore((state) => state.dataDirOverride)
  const resetDataDir = useDataStore((state) => state.useDefaultDataDir)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>设置</DialogTitle>
          <DialogDescription>管理外观与数据目录；应用直接读写所选目录，不会复制数据</DialogDescription>
        </DialogHeader>
        <AppearanceSettings />
        <div className="space-y-2 border-t border-border pt-3">
          <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            数据目录
          </div>
          <div className="rounded-md border border-border bg-secondary px-2 py-1.5 font-mono text-[11px] break-all">
            {dataDir || '—'}
          </div>
          {dataDirOverride ? (
            <div className="flex items-start gap-1.5 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-[11px] text-destructive">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
              <span className="break-all">
                环境变量 PROMPT_BOX_DATA_DIR 已生效，重启后仍会使用 {dataDirOverride}
              </span>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void (async () => {
                  if (await pickDataDir()) {
                    onOpenChange(false)
                  }
                })()
              }}
            >
              <FolderOpen />
              选择目录
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void (async () => {
                  const ok = await confirm({
                    title: '恢复默认数据目录？',
                    description: '应用将直接读写该目录，不做复制',
                    confirmText: '恢复默认',
                    danger: true,
                  })
                  if (!ok) {
                    return
                  }
                  try {
                    await resetDataDir()
                    toast.success('已恢复默认数据目录')
                    onOpenChange(false)
                  } catch {
                    toast.error('恢复默认目录失败')
                  }
                })()
              }}
            >
              <RotateCcw />
              恢复默认目录
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
