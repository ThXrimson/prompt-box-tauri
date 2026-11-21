import type { LucideIcon } from 'lucide-react'

import { cn } from '@/lib/utils'

export function EmptyState({
  icon: Icon,
  title,
  description,
  className,
  action,
}: {
  icon: LucideIcon
  title: string
  description?: string
  className?: string
  action?: React.ReactNode
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-1 px-4 py-12 text-center text-muted-foreground',
        className,
      )}
    >
      <Icon className="mb-2 size-10 opacity-30" strokeWidth={1.5} />
      <span className="text-sm font-medium text-foreground/80">{title}</span>
      {description ? <span className="text-xs text-muted-foreground">{description}</span> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  )
}
