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
import { useRef } from "react"

export interface PendingPhoto {
  readonly key: string
  readonly file: File
  readonly previewUrl: string
  readonly preEncoded?: boolean | undefined
}

export interface ImportPhotosPanelProps {
  readonly id: string
  readonly labelledBy: string
  readonly photos: ReadonlyArray<PendingPhoto>
  readonly busy: boolean
  readonly onAddFiles: (files: ReadonlyArray<File>) => void
  readonly onMovePhoto: (index: number, delta: -1 | 1) => void
  readonly onRemovePhoto: (key: string) => void
}

const PhotoListItem = ({
  item,
  index,
  total,
  busy,
  onMove,
  onRemove,
}: {
  readonly item: PendingPhoto
  readonly index: number
  readonly total: number
  readonly busy: boolean
  readonly onMove: (index: number, delta: -1 | 1) => void
  readonly onRemove: (key: string) => void
}) => (
  <li className="flex items-center gap-3 rounded-2xl border bg-card p-2.5">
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
        onClick={() => onMove(index, -1)}
      >
        <ArrowUpIcon className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Move page ${index + 1} down`}
        disabled={busy || index === total - 1}
        onClick={() => onMove(index, 1)}
      >
        <ArrowDownIcon className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Remove page ${index + 1}`}
        disabled={busy}
        onClick={() => onRemove(item.key)}
      >
        <XIcon className="size-4" />
      </Button>
    </div>
  </li>
)

const SOURCE_TILE_CLASS =
  "flex flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-3.5 text-xs font-semibold transition-transform active:scale-[0.98] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:px-3 sm:text-sm"

const SOURCE_ITEMS = [
  { key: "camera", label: "Take photo", Icon: CameraIcon, primary: true },
  { key: "library", label: "Choose library", Icon: ImageIcon, primary: false },
  { key: "pdf", label: "Choose PDF", Icon: FileTextIcon, primary: false },
] as const

type SourceKey = (typeof SOURCE_ITEMS)[number]["key"]

const EmptyPhotosDropzone = ({
  busy,
  onPick,
}: {
  readonly busy: boolean
  readonly onPick: (source: SourceKey) => void
}) => (
  <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed bg-card/50 px-4 py-6 text-center">
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium text-foreground">
        Add 1 to {importLimits.maxPhotos} recipe pages in order
      </p>
      <p className="text-xs text-muted-foreground">
        Photos and PDF pages are prepared on your device before uploading.
      </p>
    </div>
    <div className="grid w-full grid-cols-3 gap-2">
      {SOURCE_ITEMS.map(({ key, label, Icon, primary }) => (
        <button
          key={key}
          type="button"
          disabled={busy}
          onClick={() => onPick(key)}
          className={`${SOURCE_TILE_CLASS} ${
            primary
              ? "border-primary/50 bg-blush text-brand-text hover:bg-blush/80 dark:bg-accent"
              : "bg-card text-foreground hover:bg-muted"
          }`}
        >
          <Icon className="size-5" aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </div>
  </div>
)

export const ImportPhotosPanel = ({
  id,
  labelledBy,
  photos,
  busy,
  onAddFiles,
  onMovePhoto,
  onRemovePhoto,
}: ImportPhotosPanelProps) => {
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)
  const pdfInputRef = useRef<HTMLInputElement>(null)

  const handleFileList = (fileList: FileList | null) => {
    if (fileList === null || fileList.length === 0) return
    onAddFiles(Array.from(fileList))
  }

  const pickSource = (source: SourceKey) => {
    if (source === "camera") cameraInputRef.current?.click()
    else if (source === "library") galleryInputRef.current?.click()
    else pdfInputRef.current?.click()
  }

  return (
    <div id={id} role="tabpanel" aria-labelledby={labelledBy} className="flex flex-col gap-3.5">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        aria-label="Take photos"
        onChange={(event) => {
          handleFileList(event.target.files)
          event.target.value = ""
        }}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        aria-label="Choose photos"
        onChange={(event) => {
          handleFileList(event.target.files)
          event.target.value = ""
        }}
      />
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        aria-label="Choose PDF"
        onChange={(event) => {
          handleFileList(event.target.files)
          event.target.value = ""
        }}
      />

      {photos.length === 0 ? (
        <EmptyPhotosDropzone busy={busy} onPick={pickSource} />
      ) : (
        <>
          <ol aria-label="Selected photos" className="flex flex-col gap-2">
            {photos.map((item, index) => (
              <PhotoListItem
                key={item.key}
                item={item}
                index={index}
                total={photos.length}
                busy={busy}
                onMove={onMovePhoto}
                onRemove={onRemovePhoto}
              />
            ))}
          </ol>

          {photos.length < importLimits.maxPhotos ? (
            <div className="grid grid-cols-3 gap-2">
              {SOURCE_ITEMS.map(({ key, label, Icon }) => (
                <Button
                  key={key}
                  type="button"
                  variant="outline"
                  disabled={busy}
                  className="h-auto flex-col gap-1 rounded-xl border-dashed px-2 py-2 text-xs leading-tight whitespace-normal sm:h-9 sm:flex-row sm:gap-1.5 sm:px-3 sm:py-0 sm:text-sm sm:whitespace-nowrap"
                  onClick={() => pickSource(key)}
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </Button>
              ))}
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
