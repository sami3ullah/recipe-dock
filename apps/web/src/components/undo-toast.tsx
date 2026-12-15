import { Button } from "@recipe-dock/ui/components/button"
import { useEffect, useSyncExternalStore } from "react"

/** How long a toast stays, about 5 s as the spec asks. */
const SHOWN_FOR_MS = 5000

interface Toast {
  readonly id: number
  readonly message: string
  readonly onUndo?: () => void
}

let current: Toast | null = null
let nextId = 0
const listeners = new Set<() => void>()

const set = (toast: Toast | null) => {
  current = toast
  for (const listener of listeners) listener()
}

/** Shows a quiet status toast for about 5 s (for example, offline write notices). */
export const showToast = (message: string) => {
  nextId += 1
  set({ id: nextId, message })
}

/**
 * Shows "<message> · Undo" for about 5 s. It outlives navigation, so a page
 * can show it and move on (deleting a Recipe returns to My Recipes). A new
 * toast replaces the one showing.
 */
export const showUndoToast = (message: string, onUndo: () => void) => {
  nextId += 1
  set({ id: nextId, message, onUndo })
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Where toasts appear: above the phone's bottom tabs, bottom centre on desktop. */
export const UndoToaster = () => {
  const toast = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  )

  useEffect(() => {
    const timer =
      toast === null
        ? undefined
        : setTimeout(() => {
            if (current?.id === toast.id) set(null)
          }, SHOWN_FOR_MS)
    return () => clearTimeout(timer)
  }, [toast])

  return (
    <output className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-50 flex justify-center px-4 md:bottom-8">
      {toast === null ? null : (
        <div
          className={
            toast.onUndo === undefined
              ? "pointer-events-auto flex items-center rounded-2xl bg-foreground px-4 py-2.5 text-background shadow-lg"
              : "pointer-events-auto flex items-center gap-4 rounded-2xl bg-foreground py-2 pr-2 pl-4 text-background shadow-lg"
          }
        >
          <span>{toast.message}</span>
          {toast.onUndo === undefined ? null : (
            <Button
              type="button"
              variant="ghost"
              className="h-9 px-3 font-semibold text-background hover:bg-background/15 hover:text-background"
              onClick={() => {
                const undo = toast.onUndo
                set(null)
                undo?.()
              }}
            >
              Undo
            </Button>
          )}
        </div>
      )}
    </output>
  )
}
