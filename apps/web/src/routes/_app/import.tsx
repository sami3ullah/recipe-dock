import { importLimits } from "@recipe-dock/domain/import-limits"
import { Button } from "@recipe-dock/ui/components/button"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CameraIcon,
  FileTextIcon,
  ImageIcon,
  XIcon,
} from "@recipe-dock/ui/components/icons"
import { Label } from "@recipe-dock/ui/components/label"
import { Textarea } from "@recipe-dock/ui/components/textarea"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useQueryClient } from "@tanstack/react-query"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { useCallback, useEffect, useRef, useState } from "react"

import { PageTitle } from "../../components/app-shell.tsx"
import { api, failureOf } from "../../lib/api.ts"
import { uploadOriginalPhoto } from "../../lib/import-photo.ts"

type ImportMode = "camera" | "photos" | "text"

interface ImportSearch {
  readonly mode?: ImportMode | undefined
  readonly title?: string | undefined
  readonly text?: string | undefined
  readonly url?: string | undefined
  readonly shared?: string | undefined
}

const SHARE_TARGET_CACHE = "rd-share-target-v1"

interface SharedTargetMeta {
  readonly title?: string | undefined
  readonly text?: string | undefined
  readonly url?: string | undefined
  readonly files?: ReadonlyArray<{
    readonly key: string
    readonly name: string
    readonly type: string
  }>
}

interface PendingPhoto {
  readonly key: string
  readonly file: File
  readonly previewUrl: string
}

const parseMode = (value: unknown): ImportMode | undefined =>
  value === "camera" || value === "photos" || value === "text" ? value : undefined

const parseString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined

const sharedTextFromSearch = (search: ImportSearch): string =>
  [search.title, search.text, search.url]
    .filter((part): part is string => part !== undefined && part.trim() !== "")
    .join("\n\n")

const propOf = (obj: object, key: string): unknown =>
  key in obj ? Reflect.get(obj, key) : undefined

const parseSharedTargetMeta = (raw: unknown): SharedTargetMeta | null => {
  if (typeof raw !== "object" || raw === null) return null
  const rawFilesProp = propOf(raw, "files")
  const rawFiles: ReadonlyArray<unknown> = Array.isArray(rawFilesProp) ? rawFilesProp : []
  const files = rawFiles.flatMap((entry) => {
    if (typeof entry !== "object" || entry === null) return []
    const key = propOf(entry, "key")
    const name = propOf(entry, "name")
    const type = propOf(entry, "type")
    if (typeof key !== "string" || typeof name !== "string" || typeof type !== "string") {
      return []
    }
    return [{ key, name, type }]
  })
  return {
    title: parseString(propOf(raw, "title")),
    text: parseString(propOf(raw, "text")),
    url: parseString(propOf(raw, "url")),
    files,
  }
}

const ImportPage = () => {
  const search = Route.useSearch()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const initialSharedText = sharedTextFromSearch(search)
  const initialMode: ImportMode = search.mode ?? (initialSharedText !== "" ? "text" : "photos")

  const [mode, setMode] = useState<ImportMode>(initialMode)
  const [text, setText] = useState(initialSharedText)
  const [photos, setPhotos] = useState<ReadonlyArray<PendingPhoto>>([])
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [statusNote, setStatusNote] = useState<string | null>(null)

  const cameraInputRef = useRef<HTMLInputElement>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)
  const photosRef = useRef(photos)
  useEffect(() => {
    photosRef.current = photos
  }, [photos])

  // Revoke object URLs on unmount.
  useEffect(
    () => () => {
      for (const item of photosRef.current) URL.revokeObjectURL(item.previewUrl)
    },
    [],
  )

  const addIncomingFiles = useCallback((incoming: ReadonlyArray<File>) => {
    if (incoming.length === 0) return
    setProblem(null)
    setPhotos((prev) => {
      const remaining = importLimits.maxPhotos - prev.length
      if (remaining <= 0) {
        setProblem(`You can import up to ${importLimits.maxPhotos} photos at a time.`)
        return prev
      }
      const accepted = incoming.slice(0, remaining)
      if (incoming.length > remaining) {
        setProblem(`Kept the first ${importLimits.maxPhotos} photos (the maximum for one Import).`)
      }
      const next: Array<PendingPhoto> = accepted.map((file) => ({
        key: crypto.randomUUID(),
        file,
        previewUrl: URL.createObjectURL(file),
      }))
      return [...prev, ...next]
    })
  }, [])

  const addFiles = (fileList: FileList | null) => {
    if (fileList === null || fileList.length === 0) return
    addIncomingFiles(Array.from(fileList))
  }

  // Consume any shared text or photos stashed by the service worker's POST /import handler.
  useEffect(() => {
    if (search.shared !== "1" || !("caches" in window)) return undefined
    let cancelled = false
    const consume = async () => {
      try {
        const cache = await caches.open(SHARE_TARGET_CACHE)
        const metaResponse = await cache.match("/__share-target/meta")
        if (metaResponse === undefined) return
        const meta = parseSharedTargetMeta(await metaResponse.json())
        if (meta === null) return
        const loaded = await Promise.all(
          (meta.files ?? []).map(async (entry) => {
            const fileResponse = await cache.match(entry.key)
            if (fileResponse === undefined) return null
            const blob = await fileResponse.blob()
            return new File([blob], entry.name, { type: entry.type || blob.type })
          }),
        )
        const sharedFiles = loaded.filter((file): file is File => file !== null)
        await caches.delete(SHARE_TARGET_CACHE)
        if (cancelled) return
        if (sharedFiles.length > 0) {
          addIncomingFiles(sharedFiles)
          setMode("photos")
        } else {
          const combined = sharedTextFromSearch({
            title: meta.title,
            text: meta.text,
            url: meta.url,
          })
          if (combined !== "") {
            setText(combined)
            setMode("text")
          }
        }
      } catch {
        // Ignore malformed or unavailable share cache.
      }
    }
    void consume()
    return () => {
      cancelled = true
    }
  }, [addIncomingFiles, search.shared])

  const removePhoto = (key: string) => {
    setProblem(null)
    setPhotos((prev) => {
      const target = prev.find((p) => p.key === key)
      if (target !== undefined) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((p) => p.key !== key)
    })
  }

  const movePhoto = (index: number, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target >= photos.length) return
    setPhotos((prev) => {
      const copy = [...prev]
      const current = copy[index]
      const swap = copy[target]
      if (current === undefined || swap === undefined) return prev
      copy[index] = swap
      copy[target] = current
      return copy
    })
  }

  const submitText = async () => {
    const trimmed = text.trim()
    if (trimmed === "") {
      setProblem("Paste a recipe before importing.")
      return
    }
    if (trimmed.length > importLimits.maxTextChars) {
      setProblem(`Keep pasted text under ${importLimits.maxTextChars.toLocaleString()} characters.`)
      return
    }
    setBusy(true)
    setProblem(null)
    setStatusNote("Starting your Import...")
    try {
      await api.imports.create({ payload: { kind: "text", text: trimmed } })
      await queryClient.invalidateQueries({ queryKey: ["imports", "mine"] })
      void navigate({ to: "/recipes" })
    } catch (error) {
      const invalid = failureOf<"imports", "create", "ImportInvalidInput">(
        error,
        "ImportInvalidInput",
      )
      if (invalid?.reason === "text_too_long") {
        setProblem(
          `Keep pasted text under ${importLimits.maxTextChars.toLocaleString()} characters.`,
        )
      } else {
        setProblem("Couldn't start that Import. Please try again.")
      }
    } finally {
      setBusy(false)
      setStatusNote(null)
    }
  }

  const submitPhotos = async () => {
    if (photos.length < importLimits.minPhotos) {
      setProblem("Add at least one photo before importing.")
      return
    }
    setBusy(true)
    setProblem(null)
    setStatusNote(
      photos.length === 1
        ? "Resizing and uploading your photo..."
        : `Resizing and uploading ${photos.length} photos...`,
    )
    try {
      const photoIds = await Promise.all(photos.map((item) => uploadOriginalPhoto(item.file)))
      setStatusNote("Starting your Import...")
      await api.imports.create({ payload: { kind: "photos", photoIds } })
      await queryClient.invalidateQueries({ queryKey: ["imports", "mine"] })
      void navigate({ to: "/recipes" })
    } catch {
      setProblem("Couldn't upload your photos. Please try again.")
    } finally {
      setBusy(false)
      setStatusNote(null)
    }
  }

  const isTextMode = mode === "text"
  const overLimit = text.trim().length > importLimits.maxTextChars

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <PageTitle>Import a recipe</PageTitle>
        <p className="text-sm text-muted-foreground">
          Runs in the background and arrives as an English Draft on My Recipes, with your Original
          kept beside it.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="Import source">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "camera"}
          onClick={() => {
            setMode("camera")
            setProblem(null)
          }}
          className={cn(
            "flex flex-col items-center gap-1.5 rounded-2xl border px-3 py-3 text-sm font-medium transition-colors hover:bg-muted",
            mode === "camera" && "border-primary bg-blush text-brand-text dark:bg-accent",
          )}
        >
          <CameraIcon className="size-5" aria-hidden="true" />
          Take photos
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "photos"}
          onClick={() => {
            setMode("photos")
            setProblem(null)
          }}
          className={cn(
            "flex flex-col items-center gap-1.5 rounded-2xl border px-3 py-3 text-sm font-medium transition-colors hover:bg-muted",
            mode === "photos" && "border-primary bg-blush text-brand-text dark:bg-accent",
          )}
        >
          <ImageIcon className="size-5" aria-hidden="true" />
          Choose photos
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "text"}
          onClick={() => {
            setMode("text")
            setProblem(null)
          }}
          className={cn(
            "flex flex-col items-center gap-1.5 rounded-2xl border px-3 py-3 text-sm font-medium transition-colors hover:bg-muted",
            mode === "text" && "border-primary bg-blush text-brand-text dark:bg-accent",
          )}
        >
          <FileTextIcon className="size-5" aria-hidden="true" />
          Paste text
        </button>
      </div>

      {isTextMode ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <Label htmlFor="import-text">Recipe text</Label>
            <span
              className={cn(
                "text-xs tabular-nums",
                overLimit ? "font-medium text-destructive" : "text-muted-foreground",
              )}
            >
              {text.trim().length.toLocaleString()} / {importLimits.maxTextChars.toLocaleString()}
            </span>
          </div>
          <Textarea
            id="import-text"
            value={text}
            onChange={(event) => {
              setText(event.target.value)
              setProblem(null)
            }}
            rows={12}
            placeholder="Paste a recipe in any language — ingredients, steps, notes..."
            className="min-h-56 rounded-2xl bg-card text-base"
          />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            className="sr-only"
            aria-label="Take photos"
            onChange={(event) => {
              addFiles(event.target.files)
              event.target.value = ""
            }}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            aria-label="Choose photos"
            onChange={(event) => {
              addFiles(event.target.files)
              event.target.value = ""
            }}
          />

          <div className="flex flex-wrap gap-2">
            {mode === "camera" ? (
              <Button
                type="button"
                variant="outline"
                disabled={busy || photos.length >= importLimits.maxPhotos}
                onClick={() => cameraInputRef.current?.click()}
              >
                <CameraIcon className="size-4" aria-hidden="true" />
                {photos.length === 0 ? "Take photo" : "Take another photo"}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              disabled={busy || photos.length >= importLimits.maxPhotos}
              onClick={() => galleryInputRef.current?.click()}
            >
              <ImageIcon className="size-4" aria-hidden="true" />
              {photos.length === 0 ? "Choose photos" : "Add more photos"}
            </Button>
            <span className="self-center text-sm text-muted-foreground">
              {photos.length} of {importLimits.maxPhotos} pages
            </span>
          </div>

          {photos.length > 0 ? (
            <ol aria-label="Selected photos" className="flex flex-col gap-2">
              {photos.map((item, index) => (
                <li
                  key={item.key}
                  className="flex items-center gap-3 rounded-2xl border bg-card p-2.5"
                >
                  <img
                    src={item.previewUrl}
                    alt={`Page ${index + 1}`}
                    className="size-16 shrink-0 rounded-xl object-cover"
                  />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="font-medium">Page {index + 1}</span>
                    <span className="truncate text-xs text-muted-foreground">{item.file.name}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Move page ${index + 1} up`}
                      disabled={busy || index === 0}
                      onClick={() => movePhoto(index, -1)}
                    >
                      <ArrowUpIcon className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Move page ${index + 1} down`}
                      disabled={busy || index === photos.length - 1}
                      onClick={() => movePhoto(index, 1)}
                    >
                      <ArrowDownIcon className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove page ${index + 1}`}
                      disabled={busy}
                      onClick={() => removePhoto(item.key)}
                    >
                      <XIcon className="size-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="rounded-2xl border border-dashed bg-card/50 p-6 text-center text-sm text-muted-foreground">
              Add 1 to 5 photos of a recipe in page order. Photos are resized on your device before
              uploading.
            </p>
          )}
        </div>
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

      <div className="flex items-center gap-3">
        <Button
          type="button"
          size="lg"
          className="h-12 rounded-full px-6 text-base"
          disabled={busy}
          aria-busy={busy || undefined}
          onClick={() => void (isTextMode ? submitText() : submitPhotos())}
        >
          Import recipe
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="lg"
          className="h-12 rounded-full"
          disabled={busy}
          onClick={() => void navigate({ to: "/recipes" })}
        >
          Cancel
        </Button>
      </div>
    </div>
  )
}

export const Route = createFileRoute("/_app/import")({
  validateSearch: (raw): ImportSearch => ({
    mode: parseMode(raw["mode"]),
    title: parseString(raw["title"]),
    text: parseString(raw["text"]),
    url: parseString(raw["url"]),
    shared: raw["shared"] === "1" ? "1" : undefined,
  }),
  head: () => ({ meta: [{ title: "Import a recipe - Recipe Dock" }] }),
  component: ImportPage,
})
