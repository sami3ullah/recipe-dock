import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@recipe-dock/ui/components/sheet"
import { useState } from "react"

import { ImportForm } from "./import-form.tsx"

/**
 * Unified Import bottom sheet opened from the desktop sidebar "Import" button
 * or the mobile "+ Add recipe" menu.
 */
export const ImportChooserSheet = ({
  open,
  onClose,
}: {
  readonly open: boolean
  readonly onClose: () => void
}) => {
  const [busy, setBusy] = useState(false)

  const handleClose = () => {
    setBusy(false)
    onClose()
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) handleClose()
      }}
    >
      <SheetContent
        side="bottom"
        showCloseButton={!busy}
        className="mx-auto max-h-[90dvh] max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]"
      >
        <SheetHeader className="px-0 pb-2 text-left">
          <SheetTitle className="font-serif text-2xl">Import a recipe</SheetTitle>
          <SheetDescription>
            Runs in the background and arrives as an English Draft on My Recipes, with your Original
            kept beside it.
          </SheetDescription>
        </SheetHeader>
        <div className="pt-2">
          <ImportForm
            layout="sheet"
            onCancel={handleClose}
            onSubmitted={handleClose}
            onBusyChange={setBusy}
          />
        </div>
      </SheetContent>
    </Sheet>
  )
}
