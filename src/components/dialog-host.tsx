import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useDialogStore } from '@/store/dialog'

export function DialogHost() {
  const confirmRequest = useDialogStore((state) => state.confirmRequest)
  const promptRequest = useDialogStore((state) => state.promptRequest)
  const settleConfirm = useDialogStore((state) => state.settleConfirm)
  const settlePrompt = useDialogStore((state) => state.settlePrompt)

  const [value, setValue] = useState('')

  useEffect(() => {
    setValue(promptRequest?.options.defaultValue ?? '')
  }, [promptRequest])

  const confirmOptions = confirmRequest?.options
  const promptOptions = promptRequest?.options

  return (
    <>
      <Dialog
        open={confirmRequest !== null}
        onOpenChange={(open) => {
          if (!open) {
            settleConfirm(false)
          }
        }}
      >
        <DialogContent showCloseButton={false} className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{confirmOptions?.title ?? ''}</DialogTitle>
            {confirmOptions?.description ? (
              <DialogDescription>{confirmOptions.description}</DialogDescription>
            ) : null}
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => settleConfirm(false)}>
              {confirmOptions?.cancelText ?? '取消'}
            </Button>
            <Button
              variant={confirmOptions?.danger ? 'destructive' : 'default'}
              size="sm"
              onClick={() => settleConfirm(true)}
            >
              {confirmOptions?.confirmText ?? '确定'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={promptRequest !== null}
        onOpenChange={(open) => {
          if (!open) {
            settlePrompt(null)
          }
        }}
      >
        <DialogContent showCloseButton={false} className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{promptOptions?.title ?? ''}</DialogTitle>
            {promptOptions?.description ? (
              <DialogDescription>{promptOptions.description}</DialogDescription>
            ) : null}
          </DialogHeader>
          <Input
            autoFocus
            value={value}
            placeholder={promptOptions?.placeholder}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                settlePrompt(value.trim().length > 0 ? value.trim() : null)
              }
            }}
          />
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => settlePrompt(null)}>
              取消
            </Button>
            <Button
              size="sm"
              onClick={() => settlePrompt(value.trim().length > 0 ? value.trim() : null)}
            >
              {promptOptions?.confirmText ?? '确定'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
