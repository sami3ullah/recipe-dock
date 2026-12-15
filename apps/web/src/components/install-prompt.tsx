import { Button } from "@recipe-dock/ui/components/button"
import { Drawing } from "@recipe-dock/ui/components/drawing"
import { ShareIcon, SmartphoneIcon, SquarePlusIcon } from "@recipe-dock/ui/components/icons"
import { Sheet, SheetContent, SheetTitle } from "@recipe-dock/ui/components/sheet"
import { useState } from "react"

import { useInstallPrompt } from "../lib/install-prompt.ts"

/** Two illustrated Safari steps for iOS / iPadOS Members (no browser install API). */
const IosInstallSheet = ({
  open,
  onClose,
}: {
  readonly open: boolean
  readonly onClose: () => void
}) => (
  <Sheet open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
    <SheetContent
      side="bottom"
      className="mx-auto max-w-xl rounded-t-3xl p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]"
    >
      <SheetTitle className="font-serif text-2xl">Add Recipe Dock to your home screen</SheetTitle>
      <p className="text-sm text-muted-foreground">
        Your recent recipes stay ready, even with no signal.
      </p>
      <ol className="flex flex-col gap-3 py-2">
        <li className="flex items-center gap-3.5 rounded-2xl bg-sunken p-3.5">
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-card text-primary shadow-xs"
          >
            <ShareIcon className="size-5" />
          </span>
          <span className="text-sm">
            1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
          </span>
        </li>
        <li className="flex items-center gap-3.5 rounded-2xl bg-sunken p-3.5">
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-card text-primary shadow-xs"
          >
            <SquarePlusIcon className="size-5" />
          </span>
          <span className="text-sm">
            2. Scroll and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
          </span>
        </li>
      </ol>
      <Button type="button" size="lg" className="h-11 w-full" onClick={onClose}>
        Got it
      </Button>
    </SheetContent>
  </Sheet>
)

/**
 * Quiet, dismissible install card at the top of My Recipes. Shown only after
 * 2 separate days and one opened Recipe Overview, never when installed.
 */
export const InstallPromptCard = () => {
  const { decision, dismiss, promptChromium } = useInstallPrompt("my-recipes")
  const [iosSheetOpen, setIosSheetOpen] = useState(false)

  if (decision === "hidden") return null

  const onInstall = () => {
    if (decision === "chromium-prompt") {
      void promptChromium()
    } else {
      setIosSheetOpen(true)
    }
  }

  return (
    <>
      <section
        aria-labelledby="install-card-heading"
        className="flex flex-col gap-4 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center sm:p-5"
      >
        <div
          aria-hidden="true"
          className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-sunken text-draw"
        >
          <Drawing technique="pot" still className="h-11 w-auto" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="install-card-heading" className="font-serif text-xl">
              Keep Recipe Dock on your home screen
            </h2>
            <p className="text-sm text-muted-foreground">
              Your recent recipes stay ready, even with no signal.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="lg" className="h-10 rounded-full px-4" onClick={onInstall}>
              Add to home screen
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="lg"
              className="h-10 rounded-full px-4 text-muted-foreground"
              onClick={dismiss}
            >
              Not now
            </Button>
          </div>
        </div>
      </section>
      <IosInstallSheet open={iosSheetOpen} onClose={() => setIosSheetOpen(false)} />
    </>
  )
}

/**
 * Settings row for installing Recipe Dock whenever the app isn't installed
 * and the platform supports install (Chromium) or is iOS Safari.
 */
export const SettingsInstallRow = () => {
  const { decision, promptChromium } = useInstallPrompt("settings")
  const [iosSheetOpen, setIosSheetOpen] = useState(false)

  if (decision === "hidden") return null

  const onInstall = () => {
    if (decision === "chromium-prompt") {
      void promptChromium()
    } else {
      setIosSheetOpen(true)
    }
  }

  return (
    <>
      <section
        aria-labelledby="settings-App"
        className="flex flex-col gap-3 rounded-2xl border bg-card p-5"
      >
        <h2 id="settings-App" className="font-serif text-xl">
          App
        </h2>
        <p className="text-sm text-muted-foreground">
          Add Recipe Dock to your home screen so your recent recipes stay ready offline.
        </p>
        <div>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-10 gap-2 px-4"
            onClick={onInstall}
          >
            <SmartphoneIcon className="size-4" aria-hidden="true" />
            Add to home screen
          </Button>
        </div>
      </section>
      <IosInstallSheet open={iosSheetOpen} onClose={() => setIosSheetOpen(false)} />
    </>
  )
}
