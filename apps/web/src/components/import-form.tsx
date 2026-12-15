import { importLimits } from "@recipe-dock/domain/import-limits"
import { Button } from "@recipe-dock/ui/components/button"
import { FileTextIcon, ImageIcon } from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react"

import { consumeSharedTarget } from "../lib/share-target.ts"
import { ImportPhotosPanel } from "./import-photos-panel.tsx"
import { ImportTextPanel } from "./import-text-panel.tsx"
import { useImportPhotos } from "./use-import-photos.ts"
import { useImportSubmit } from "./use-import-submit.ts"

export type ImportTab = "photos" | "text"

export interface ImportFormProps {
  readonly initialTab?: ImportTab | undefined
  readonly initialText?: string | undefined
  readonly consumeShareTarget?: boolean | undefined
  readonly layout?: "sheet" | "page" | undefined
  readonly onCancel?: (() => void) | undefined
  readonly onSubmitted?: (() => void) | undefined
  readonly onBusyChange?: ((busy: boolean) => void) | undefined
}

const ImportTabList = ({
  tab,
  photoCount,
  photosTabId,
  textTabId,
  photosPanelId,
  textPanelId,
  onSelect,
}: {
  readonly tab: ImportTab
  readonly photoCount: number
  readonly photosTabId: string
  readonly textTabId: string
  readonly photosPanelId: string
  readonly textPanelId: string
  readonly onSelect: (next: ImportTab) => void
}) => {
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
        <span>Photos</span>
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

/**
 * Unified 2-tab Import flow ("Photos" | "Paste text").
 */
export const ImportForm = ({
  initialTab = "photos",
  initialText = "",
  consumeShareTarget = false,
  layout = "page",
  onCancel,
  onSubmitted,
  onBusyChange,
}: ImportFormProps) => {
  const baseId = useId()
  const [tab, setTab] = useState<ImportTab>(initialTab)
  const [text, setText] = useState(initialText)
  const [problem, setProblem] = useState<string | null>(null)

  const { photos, addIncomingFiles, removePhoto, movePhoto } = useImportPhotos(setProblem)
  const { busy, statusNote, submitText, submitPhotos } = useImportSubmit({
    onProblem: setProblem,
    onSubmitted,
    onBusyChange,
  })

  useEffect(() => {
    if (!consumeShareTarget) return undefined
    let cancelled = false
    const load = async () => {
      const payload = await consumeSharedTarget()
      if (cancelled || payload === null) return
      if (payload.kind === "photos") {
        addIncomingFiles(payload.files)
        setTab("photos")
      } else {
        setText(payload.text)
        setTab("text")
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [addIncomingFiles, consumeShareTarget])

  const photosTabId = `${baseId}-tab-photos`
  const textTabId = `${baseId}-tab-text`
  const photosPanelId = `${baseId}-panel-photos`
  const textPanelId = `${baseId}-panel-text`
  const isTextTab = tab === "text"
  const overLimit = text.trim().length > importLimits.maxTextChars
  const canImport = isTextTab ? text.trim().length > 0 && !overLimit : photos.length > 0

  return (
    <div className="flex flex-col gap-5">
      <ImportTabList
        tab={tab}
        photoCount={photos.length}
        photosTabId={photosTabId}
        textTabId={textTabId}
        photosPanelId={photosPanelId}
        textPanelId={textPanelId}
        onSelect={(next) => {
          setTab(next)
          setProblem(null)
        }}
      />

      {isTextTab ? (
        <ImportTextPanel
          id={textPanelId}
          labelledBy={textTabId}
          text={text}
          overLimit={overLimit}
          layout={layout}
          onChange={(next) => {
            setText(next)
            setProblem(null)
          }}
        />
      ) : (
        <ImportPhotosPanel
          id={photosPanelId}
          labelledBy={photosTabId}
          photos={photos}
          busy={busy}
          onAddFiles={addIncomingFiles}
          onMovePhoto={movePhoto}
          onRemovePhoto={removePhoto}
        />
      )}

      {problem !== null ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}

      {statusNote !== null ? (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {statusNote}
        </p>
      ) : null}

      <div className={cn("flex items-center gap-3", layout === "sheet" && "pt-1")}>
        <Button
          type="button"
          size="lg"
          className={cn("h-12 rounded-full px-6 text-base", layout === "sheet" && "w-full")}
          disabled={busy || !canImport}
          aria-busy={busy || undefined}
          onClick={() => void (isTextTab ? submitText(text) : submitPhotos(photos))}
        >
          Import recipe
        </Button>
        {layout === "page" && onCancel !== undefined ? (
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="h-12 rounded-full"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </Button>
        ) : null}
      </div>
    </div>
  )
}
