import { CameraIcon, FileTextIcon, ImageIcon } from "@recipe-dock/ui/components/icons"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@recipe-dock/ui/components/sheet"
import { useNavigate } from "@tanstack/react-router"

const optionClass =
  "flex items-center gap-3.5 rounded-2xl border bg-card px-4 py-3.5 text-left transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"

/**
 * Chooser opened by the Import button next to "Write a recipe":
 * Take photos, Choose photos, or Paste text.
 */
export const ImportChooserSheet = ({
  open,
  onClose,
}: {
  readonly open: boolean
  readonly onClose: () => void
}) => {
  const navigate = useNavigate()

  const go = (mode: "camera" | "photos" | "text") => {
    onClose()
    void navigate({ to: "/import", search: { mode } })
  }

  return (
    <Sheet open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <SheetContent side="bottom" className="mx-auto max-w-lg rounded-t-3xl px-5 pb-8">
        <SheetHeader className="px-0 pb-2 text-left">
          <SheetTitle className="font-serif text-2xl">Import a recipe</SheetTitle>
          <SheetDescription>
            Turn photos of a handwritten or printed page, or pasted text, into an English Draft.
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-2.5 pt-2">
          <button type="button" className={optionClass} onClick={() => go("camera")}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted">
              <CameraIcon className="size-5" aria-hidden="true" />
            </span>
            <span className="flex flex-col">
              <span className="font-medium">Take photos</span>
              <span className="text-sm text-muted-foreground">
                Snap 1 to 5 pages with your camera
              </span>
            </span>
          </button>

          <button type="button" className={optionClass} onClick={() => go("photos")}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted">
              <ImageIcon className="size-5" aria-hidden="true" />
            </span>
            <span className="flex flex-col">
              <span className="font-medium">Choose photos</span>
              <span className="text-sm text-muted-foreground">
                Pick 1 to 5 photos from your device
              </span>
            </span>
          </button>

          <button type="button" className={optionClass} onClick={() => go("text")}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted">
              <FileTextIcon className="size-5" aria-hidden="true" />
            </span>
            <span className="flex flex-col">
              <span className="font-medium">Paste text</span>
              <span className="text-sm text-muted-foreground">
                Paste a recipe note or message (up to 10,000 characters)
              </span>
            </span>
          </button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
