import { buttonVariants } from "@recipe-dock/ui/components/button"
import { PenLineIcon, PlusIcon, UploadIcon } from "@recipe-dock/ui/components/icons"
import { Popover, PopoverContent, PopoverTrigger } from "@recipe-dock/ui/components/popover"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useLocation, useNavigate } from "@tanstack/react-router"
import { useState } from "react"

import { OFFLINE_WRITE_MESSAGE, useOnline } from "../lib/online.ts"
import { showToast } from "./undo-toast.tsx"

/**
 * Single mobile "+ Add recipe" FAB with an anchored Popover menu for
 * "Import recipe" and "Write a recipe".
 */
export const MobileAddRecipeFab = ({ onSelectImport }: { readonly onSelectImport: () => void }) => {
  const [openForPathname, setOpenForPathname] = useState<string | null>(null)
  const online = useOnline()
  const navigate = useNavigate()
  const pathname = useLocation({ select: (location) => location.pathname })
  const menuOpen = openForPathname === pathname
  const setMenuOpen = (next: boolean) => setOpenForPathname(next ? pathname : null)

  const handleImport = () => {
    setMenuOpen(false)
    if (!online) {
      showToast(OFFLINE_WRITE_MESSAGE)
      return
    }
    onSelectImport()
  }

  const handleWrite = () => {
    setMenuOpen(false)
    if (!online) {
      showToast(OFFLINE_WRITE_MESSAGE)
      return
    }
    void navigate({ to: "/recipes/new" })
  }

  return (
    <div className="md:hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+4rem)] z-10 h-20 bg-gradient-to-t from-background via-background/70 to-transparent"
      />

      {menuOpen ? (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-20 bg-black/45" />
      ) : null}

      <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger
          className={cn(
            buttonVariants({ size: "lg" }),
            "fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] z-30 h-12 gap-2 rounded-full px-5 text-base shadow-lg transition-[transform,background-color,color] duration-[140ms] ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100",
            menuOpen && "border border-border bg-card text-foreground hover:bg-muted",
          )}
        >
          <PlusIcon
            className={cn("size-5 transition-transform duration-200", menuOpen && "rotate-45")}
            aria-hidden="true"
          />
          {menuOpen ? "Close" : "Add recipe"}
        </PopoverTrigger>

        <PopoverContent
          side="top"
          align="end"
          sideOffset={12}
          aria-label="Add recipe options"
          className="z-30 w-64 gap-0 overscroll-contain rounded-2xl border bg-card p-1.5 shadow-xl"
        >
          <button
            type="button"
            onClick={handleImport}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-[transform,background-color] duration-[140ms] ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blush text-brand-text dark:bg-accent">
              <UploadIcon className="size-4" aria-hidden="true" />
            </span>
            <span className="flex flex-col">
              <span className="text-sm font-semibold">Import recipe</span>
              <span className="text-xs text-muted-foreground">Photos or pasted text</span>
            </span>
          </button>

          <div className="mx-2.5 my-1 h-px bg-border" />

          <button
            type="button"
            onClick={handleWrite}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-[transform,background-color] duration-[140ms] ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
              <PenLineIcon className="size-4" aria-hidden="true" />
            </span>
            <span className="flex flex-col">
              <span className="text-sm font-semibold">Write a recipe</span>
              <span className="text-xs text-muted-foreground">Start a new blank recipe</span>
            </span>
          </button>
        </PopoverContent>
      </Popover>
    </div>
  )
}
