import { Button } from "@recipe-dock/ui/components/button"
import {
  RotateCcwIcon,
  Trash2Icon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { type MouseEvent as ReactMouseEvent, useState } from "react"

import { api, originalPhotoUrl, originalQuery } from "../../lib/api.ts"
import { queryKeys } from "../../lib/query-keys.ts"
import { ConfirmSheet } from "../confirm-sheet.tsx"

interface ZoomPoint {
  readonly x: number
  readonly y: number
}

const ZoomableOriginalPhoto = ({
  src,
  pageNumber,
  totalPages,
}: {
  readonly src: string
  readonly pageNumber: number
  readonly totalPages: number
}) => {
  const [zoom, setZoom] = useState<ZoomPoint | null>(null)

  const toggleZoom = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (zoom !== null) {
      setZoom(null)
      return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const x =
      rect.width > 0
        ? Math.min(100, Math.max(0, ((event.clientX - rect.left) / rect.width) * 100))
        : 50
    const y =
      rect.height > 0
        ? Math.min(100, Math.max(0, ((event.clientY - rect.top) / rect.height) * 100))
        : 50
    setZoom({ x, y })
  }

  return (
    <div className="flex flex-col gap-1.5">
      {totalPages > 1 ? (
        <span className="text-xs text-muted-foreground">
          Page {pageNumber} of {totalPages}
        </span>
      ) : null}
      <button
        type="button"
        data-testid="original-photo"
        data-zoomed={zoom !== null ? "true" : "false"}
        aria-label={
          zoom === null
            ? `Zoom into original page ${pageNumber}`
            : `Reset zoom on original page ${pageNumber}`
        }
        onClick={toggleZoom}
        className="group relative overflow-hidden rounded-xl border bg-muted text-left focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <img
          src={src}
          alt={`Original recipe page ${pageNumber}`}
          style={
            zoom === null
              ? undefined
              : {
                  transform: "scale(2.5)",
                  transformOrigin: `${zoom.x.toFixed(1)}% ${zoom.y.toFixed(1)}%`,
                }
          }
          className={cn(
            "block w-full transition-transform duration-200 select-none",
            zoom === null ? "cursor-zoom-in" : "cursor-zoom-out",
          )}
        />
        <span className="pointer-events-none absolute right-2 bottom-2 flex items-center gap-1 rounded-full bg-background/85 px-2.5 py-1 text-xs font-medium text-foreground shadow-sm backdrop-blur">
          {zoom === null ? (
            <>
              <ZoomInIcon className="size-3.5" aria-hidden="true" />
              Tap to zoom
            </>
          ) : (
            <>
              <ZoomOutIcon className="size-3.5" aria-hidden="true" />
              Tap to reset
            </>
          )}
        </span>
      </button>
    </div>
  )
}

/**
 * Owner-only Original viewer shown beside the editor (side panel on desktop,
 * below the form on phone). Supports tap-to-zoom on photos, "Import again",
 * and deleting the Original.
 */
export const OriginalPanel = ({
  originalId,
  onDeleted,
  className,
}: {
  readonly originalId: string
  readonly onDeleted: () => void
  readonly className?: string
}) => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: original, isPending, isError } = useQuery(originalQuery(originalId))
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  if (isError) return null

  const importAgain = async () => {
    if (busy) return
    setBusy(true)
    setFailed(false)
    try {
      await api.imports.importAgain({ params: { originalId } })
      await queryClient.invalidateQueries({ queryKey: queryKeys.imports.mine() })
      void navigate({ to: "/recipes" })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const deleteOriginal = async () => {
    if (busy) return
    setBusy(true)
    setFailed(false)
    try {
      await api.imports.deleteOriginal({ params: { originalId } })
      await queryClient.invalidateQueries({ queryKey: queryKeys.originals.detail(originalId) })
      await queryClient.invalidateQueries({ queryKey: queryKeys.recipes.all })
      setConfirmDelete(false)
      onDeleted()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      aria-label="Original"
      data-testid="original-panel"
      className={cn("flex flex-col gap-3 rounded-2xl border bg-card p-5 text-sm", className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Original
        </p>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy || original === undefined}
            onClick={() => void importAgain()}
          >
            <RotateCcwIcon className="size-3.5" aria-hidden="true" />
            Import again
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy || original === undefined}
            onClick={() => setConfirmDelete(true)}
            className="text-destructive hover:text-destructive"
          >
            <Trash2Icon className="size-3.5" aria-hidden="true" />
            Delete
          </Button>
        </div>
      </div>

      {failed ? (
        <p role="alert" className="text-xs text-destructive">
          That didn't work. Please try again.
        </p>
      ) : null}

      {isPending || original === undefined ? (
        <p className="text-muted-foreground">Loading original...</p>
      ) : original.kind === "text" ? (
        <pre
          data-testid="original-text"
          className="max-h-96 overflow-y-auto rounded-xl bg-muted/50 p-3 font-sans text-sm leading-relaxed whitespace-pre-wrap text-foreground"
        >
          {original.text ?? ""}
        </pre>
      ) : (
        <div className="flex flex-col gap-3">
          {original.photoIds.map((photoId, idx) => (
            <ZoomableOriginalPhoto
              key={photoId}
              src={originalPhotoUrl(original.id, photoId)}
              pageNumber={idx + 1}
              totalPages={original.photoIds.length}
            />
          ))}
        </div>
      )}

      <ConfirmSheet
        open={confirmDelete}
        title="Delete this original?"
        action="Delete original"
        danger
        busy={busy}
        failed={failed}
        onConfirm={() => void deleteOriginal()}
        onClose={() => setConfirmDelete(false)}
      >
        <p>The original photos or text will be permanently deleted. Your recipe stays untouched.</p>
      </ConfirmSheet>
    </section>
  )
}
