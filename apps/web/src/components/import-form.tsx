import { importLimits } from "@recipe-dock/domain/import-limits"
import { Button } from "@recipe-dock/ui/components/button"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useEffect, useId, useState } from "react"

import { consumeSharedTarget } from "../lib/share-target.ts"
import { ImportPhotosPanel } from "./import-photos-panel.tsx"
import { type ImportTab, ImportTabList } from "./import-tab-list.tsx"
import { ImportTextPanel } from "./import-text-panel.tsx"
import { useImportPhotos } from "./use-import-photos.ts"
import { useImportSubmit } from "./use-import-submit.ts"

export type { ImportTab }

export interface ImportFormProps {
  readonly initialTab?: ImportTab | undefined
  readonly initialText?: string | undefined
  readonly consumeShareTarget?: boolean | undefined
  readonly layout?: "sheet" | "page" | undefined
  readonly onCancel?: (() => void) | undefined
  readonly onSubmitted?: (() => void) | undefined
  readonly onBusyChange?: ((busy: boolean) => void) | undefined
}

const ImportFormActions = ({
  layout,
  busy,
  canImport,
  onImport,
  onCancel,
}: {
  readonly layout: "sheet" | "page"
  readonly busy: boolean
  readonly canImport: boolean
  readonly onImport: () => void
  readonly onCancel?: (() => void) | undefined
}) => (
  <div className={cn("flex items-center gap-3", layout === "sheet" && "pt-1")}>
    <Button
      type="button"
      size="lg"
      className={cn("h-12 rounded-full px-6 text-base", layout === "sheet" && "w-full")}
      disabled={busy || !canImport}
      aria-busy={busy || undefined}
      onClick={onImport}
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
)

/**
 * Unified 2-tab Import flow ("Photos & PDF" | "Paste text").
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

  const { photos, readingPdf, addIncomingFiles, removePhoto, movePhoto } =
    useImportPhotos(setProblem)
  const { busy, statusNote, submitText, submitPhotos } = useImportSubmit({
    onProblem: setProblem,
    onSubmitted,
  })
  const isBusy = busy || readingPdf
  const activeStatusNote = statusNote ?? (readingPdf ? "Reading PDF pages..." : null)

  useEffect(() => {
    onBusyChange?.(isBusy)
  }, [isBusy, onBusyChange])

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
          busy={isBusy}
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

      {activeStatusNote !== null ? (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {activeStatusNote}
        </p>
      ) : null}

      <ImportFormActions
        layout={layout}
        busy={isBusy}
        canImport={canImport}
        onImport={() => void (isTextTab ? submitText(text) : submitPhotos(photos))}
        onCancel={onCancel}
      />
    </div>
  )
}
