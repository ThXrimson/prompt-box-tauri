import { Menu } from '@base-ui/react/menu'
import { Popover } from '@base-ui/react/popover'
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'

export interface ContextMenuAction {
  label: string
  run: () => void
  disabled?: boolean
  danger?: boolean
  separator?: boolean
  shortcut?: string
}
interface MenuRequest {
  x: number
  y: number
  target: HTMLElement
  label: string
  actions: ContextMenuAction[]
  preserveFocus?: boolean
}
const MenuContext = createContext<((request: MenuRequest) => void) | null>(null)

function TextActionMenu({ request, open, onClose }: { request: MenuRequest; open: boolean; onClose: () => void }) {
  const popupRef = useRef<HTMLDivElement | null>(null)
  const menuId = useId()
  const [activeOption, setActiveOption] = useState<{ request: MenuRequest; index: number } | null>(null)
  const active = activeOption?.request === request ? activeOption.index : -1
  const activeRef = useRef(-1)
  useEffect(() => {
    if (!open) return
    const target = request.target
    const previousControls = target.getAttribute('aria-controls')
    const previousActive = target.getAttribute('aria-activedescendant')
    target.setAttribute('aria-controls', menuId)
    const keyboard = (event: globalThis.KeyboardEvent) => {
      if (event.target !== target && !(event.target instanceof Node && popupRef.current?.contains(event.target))) return
      if (event.key === 'Tab') { onClose(); return }
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
        return
      }
      const enabled = request.actions.flatMap((item, index) => item.disabled ? [] : [index])
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault()
        event.stopPropagation()
        setActiveOption((current) => {
          if (event.key === 'Home') return { request, index: enabled[0] ?? -1 }
          if (event.key === 'End') return { request, index: enabled.at(-1) ?? -1 }
          const index = enabled.indexOf(current?.request === request ? current.index : -1)
          const next = event.key === 'ArrowDown' ? index + 1 : index < 0 ? enabled.length - 1 : index - 1
          return { request, index: enabled[(next + enabled.length) % enabled.length] ?? -1 }
        })
        return
      }
      const action = event.ctrlKey || event.metaKey
        ? request.actions.find((item) => item.shortcut === `Ctrl+${event.key.toUpperCase()}`)
        : event.key === 'Enter' ? request.actions[activeRef.current] : undefined
      // Editing keystrokes close the menu instead of leaving stale selection actions open.
      if (!action && !['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) { onClose(); return }
      if (action) {
        event.preventDefault()
        event.stopPropagation()
        if (!action.disabled) { onClose(); action.run() }
      }
    }
    const pointer = (event: PointerEvent) => {
      // The dismissal click closes the menu without moving the editor's caret or focus.
      if (event.button === 0) event.preventDefault()
    }
    document.addEventListener('keydown', keyboard, true)
    document.addEventListener('pointerdown', pointer, true)
    return () => {
      document.removeEventListener('keydown', keyboard, true)
      document.removeEventListener('pointerdown', pointer, true)
      if (previousControls === null) target.removeAttribute('aria-controls')
      else target.setAttribute('aria-controls', previousControls)
      if (previousActive === null) target.removeAttribute('aria-activedescendant')
      else target.setAttribute('aria-activedescendant', previousActive)
    }
  }, [request, open, onClose, menuId])
  useEffect(() => {
    activeRef.current = active
    if (!open) return
    if (active < 0) request.target.removeAttribute('aria-activedescendant')
    else {
      request.target.setAttribute('aria-activedescendant', `${menuId}-${active}`)
      popupRef.current?.querySelector(`[data-action-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
    }
  }, [active, menuId, request, open])
  return <Popover.Root open={open} modal={false} onOpenChange={(next) => { if (!next) onClose() }}>
    <Popover.Portal>
      <Popover.Positioner anchor={{ getBoundingClientRect: () => new DOMRect(request.x, request.y, 0, 0) }}
        side="bottom" align="start" sideOffset={2} collisionPadding={8} positionMethod="fixed" className="z-50 outline-none">
        <Popover.Popup ref={popupRef} id={menuId} role="menu" aria-label={request.label} data-app-context-menu
          initialFocus={false} finalFocus={false}
          className="material-popover min-w-44 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-lg border border-border p-1 text-popover-foreground outline-none"
          style={{ maxHeight: 'var(--available-height)' }}>
          {request.actions.map((action, index) => <div key={action.label}>
            {action.separator ? <div role="separator" className="my-1 h-px bg-border" /> : null}
            <button type="button" role="menuitem" tabIndex={-1} id={`${menuId}-${index}`} data-action-index={index}
              disabled={action.disabled} aria-disabled={action.disabled || undefined}
              onPointerMove={() => { if (!action.disabled) setActiveOption({ request, index }) }}
              onClick={() => { onClose(); action.run() }}
              className={`flex min-h-8 w-full cursor-default items-center gap-4 rounded-md px-2 py-1 text-left text-xs outline-none disabled:opacity-40 ${index === active ? 'bg-accent' : ''} ${action.danger ? 'text-destructive' : ''}`}>
              <span className="flex-1">{action.label}</span>
              {action.shortcut ? <span className="text-[10px] text-muted-foreground">{action.shortcut}</span> : null}
            </button>
          </div>)}
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>
}

export function AppContextMenuProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<MenuRequest | null>(null)
  const [open, setOpen] = useState(false)
  const show = useCallback((next: MenuRequest) => {
    setRequest(next)
    setOpen(true)
  }, [])
  const close = useCallback(() => setOpen(false), [])
  return (
    <MenuContext.Provider value={show}>
      {children}
      {request?.preserveFocus ? <TextActionMenu request={request} open={open} onClose={close} /> : (
      <Menu.Root open={open} onOpenChange={setOpen} modal={false}>
        {request ? <Menu.Portal>
          <Menu.Positioner anchor={{ getBoundingClientRect: () => new DOMRect(request.x, request.y, 0, 0) }}
            side="bottom" align="start" sideOffset={2} collisionPadding={8} positionMethod="fixed" className="z-50 outline-none">
            <Menu.Popup aria-label={request.label} data-app-context-menu finalFocus={() => request.target.isConnected ? request.target : false}
              onKeyDown={(event) => {
                if (!event.ctrlKey && !event.metaKey) return
                const key = event.key.toUpperCase()
                const action = request.actions.find((item) => item.shortcut === `Ctrl+${key}`)
                if (!action) return
                event.preventDefault()
                event.stopPropagation()
                if (!action.disabled) {
                  setOpen(false)
                  action.run()
                }
              }}
              className="material-popover min-w-44 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-lg border border-border p-1 text-popover-foreground outline-none"
              style={{ maxHeight: 'var(--available-height)' }}>
              {request.actions.map((action) => <div key={action.label}>
                {action.separator ? <Menu.Separator className="my-1 h-px bg-border" /> : null}
                <Menu.Item disabled={action.disabled} label={action.label} onClick={action.run}
                  className={`flex min-h-8 cursor-default items-center gap-4 rounded-md px-2 py-1 text-xs outline-none data-highlighted:bg-accent data-disabled:opacity-40 ${action.danger ? 'text-destructive data-highlighted:bg-destructive/10' : ''}`}>
                  <span className="flex-1">{action.label}</span>
                  {action.shortcut ? <span className="text-[10px] text-muted-foreground">{action.shortcut}</span> : null}
                </Menu.Item>
              </div>)}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal> : null}
      </Menu.Root>
      )}
    </MenuContext.Provider>
  )
}

export function useContextMenu(actions: ContextMenuAction[], label: string) {
  const show = useContext(MenuContext)
  if (!show) throw new Error('Context menus require AppContextMenuProvider')
  return {
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      event.preventDefault()
      event.stopPropagation()
      show({ x: event.clientX, y: event.clientY, target: event.currentTarget, label, actions })
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
      event.preventDefault()
      event.stopPropagation()
      const rect = event.currentTarget.getBoundingClientRect()
      show({ x: rect.left, y: rect.bottom, target: event.currentTarget, label, actions })
    },
  }
}

export function useContextMenuHost() {
  const show = useContext(MenuContext)
  if (!show) throw new Error('Context menus require AppContextMenuProvider')
  return show
}
