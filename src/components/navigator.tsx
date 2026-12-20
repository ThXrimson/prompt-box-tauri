import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

export function Navigator({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        'material-panel flex flex-wrap items-center gap-2 rounded-lg border border-border px-2.5 py-1.5',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function NavigatorSpacer() {
  return <div className="flex-1" />
}
