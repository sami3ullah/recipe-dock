import { importLimits } from "@recipe-dock/domain/import-limits"
import { FileTextIcon, ImageIcon } from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"
import { type KeyboardEvent, useRef } from "react"

export type ImportTab = "photos" | "text"

export interface ImportTabListProps {
  readonly tab: ImportTab
  readonly photoCount: number
  readonly photosTabId: string
  readonly textTabId: string
  readonly photosPanelId: string
  readonly textPanelId: string
  readonly onSelect: (next: ImportTab) => void
}

export const ImportTabList = ({
  tab,
  photoCount,
  photosTabId,
  textTabId,
  photosPanelId,
  textPanelId,
  onSelect,
}: ImportTabListProps) => {
  const photosTabRef = useRef<HTMLButtonElement>(null)
  const textTabRef = useRef<HTMLButtonElement>(null)

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    let next: ImportTab | null = null
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      next = tab === "photos" ? "text" : "photos"
    } else if (event.key === "Home") {
      next = "photos"
    } else if (event.key === "End") {
      next = "text"
    }
    if (next === null) return
    event.preventDefault()
    onSelect(next)
    ;(next === "photos" ? photosTabRef : textTabRef).current?.focus()
  }

  return (
    <div
      className="grid grid-cols-2 gap-1 rounded-xl border bg-sunken p-1"
      role="tablist"
      aria-label="Import source"
    >
      <button
        ref={photosTabRef}
        id={photosTabId}
        type="button"
        role="tab"
        aria-selected={tab === "photos"}
        aria-controls={photosPanelId}
        tabIndex={tab === "photos" ? 0 : -1}
        onClick={() => onSelect("photos")}
        onKeyDown={handleKeyDown}
        className={cn(
          "flex h-9 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
          tab === "photos"
            ? "border border-border bg-card text-foreground shadow-xs"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <ImageIcon className="size-4" aria-hidden="true" />
        <span>Photos &amp; PDF</span>
        <span
          className={cn(
            "rounded-full px-1.5 py-0.5 text-[11px] leading-none tabular-nums",
            photoCount > 0
              ? "bg-blush text-brand-text dark:bg-accent"
              : "bg-muted text-muted-foreground",
          )}
        >
          {photoCount}/{importLimits.maxPhotos}
        </span>
      </button>

      <button
        ref={textTabRef}
        id={textTabId}
        type="button"
        role="tab"
        aria-selected={tab === "text"}
        aria-controls={textPanelId}
        tabIndex={tab === "text" ? 0 : -1}
        onClick={() => onSelect("text")}
        onKeyDown={handleKeyDown}
        className={cn(
          "flex h-9 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
          tab === "text"
            ? "border border-border bg-card text-foreground shadow-xs"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <FileTextIcon className="size-4" aria-hidden="true" />
        <span>Paste text</span>
      </button>
    </div>
  )
}
