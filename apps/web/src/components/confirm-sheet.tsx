import { Button } from "@recipe-dock/ui/components/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@recipe-dock/ui/components/sheet"
import type { ReactNode } from "react"

/**
 * A confirm sheet: a question, what will happen, then the one action and
 * Cancel. `failed` shows a gentle retry line; `extra` sits above the buttons
 * (such as Unpublish's "Make it Private instead").
 */
export const ConfirmSheet = ({
  open,
  title,
  children,
  action,
  danger = false,
  busy,
  failed,
  onConfirm,
  onClose,
  extra,
}: {
  readonly open: boolean
  readonly title: string
  readonly children: ReactNode
  readonly action: string
  readonly danger?: boolean
  readonly busy: boolean
  readonly failed: boolean
  readonly onConfirm: () => void
  readonly onClose: () => void
  readonly extra?: ReactNode
}) => (
  <Sheet open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
    <SheetContent
      side="bottom"
      showCloseButton={false}
      className="mx-auto max-w-xl rounded-t-3xl p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]"
    >
      <div className="flex flex-col gap-4">
        <SheetTitle className="font-serif text-2xl">{title}</SheetTitle>
        <SheetDescription render={<div />} className="flex flex-col gap-2 text-base">
          {children}
        </SheetDescription>
        {failed ? (
          <p role="alert" className="text-sm text-destructive">
            That didn't work. Please try again.
          </p>
        ) : null}
        {extra}
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Button
            type="button"
            variant={danger ? "destructive" : "default"}
            className="h-12 flex-1 rounded-full text-base"
            aria-busy={busy || undefined}
            onClick={onConfirm}
          >
            {action}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-12 flex-1 rounded-full text-base"
            onClick={onClose}
          >
            Cancel
          </Button>
        </div>
      </div>
    </SheetContent>
  </Sheet>
)
