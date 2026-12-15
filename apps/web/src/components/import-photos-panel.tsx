import { importLimits } from "@recipe-dock/domain/import-limits"
import { Button } from "@recipe-dock/ui/components/button"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CameraIcon,
  ImageIcon,
  XIcon,
} from "@recipe-dock/ui/components/icons"
import { useRef } from "react"

export interface PendingPhoto {
  readonly key: string
  readonly file: File
  readonly previewUrl: string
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

const EmptyPhotosDropzone = ({
  busy,
  onTakePhoto,
  onChooseLibrary,
}: {
  readonly busy: boolean
  readonly onTakePhoto: () => void
  readonly onChooseLibrary: () => void
}) => (
  <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed bg-card/50 px-4 py-6 text-center">
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium text-foreground">
        Add 1 to {importLimits.maxPhotos} recipe pages in order
      </p>
      <p className="text-xs text-muted-foreground">
        Photos are resized on your device before uploading.
      </p>
    </div>
    <div className="grid w-full grid-cols-2 gap-2.5">
      <button
        type="button"
        disabled={busy}
        onClick={onTakePhoto}
        className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-primary/50 bg-blush px-3 py-3.5 text-sm font-semibold text-brand-text transition-transform hover:bg-blush/80 active:scale-[0.98] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-accent"
      >
        <CameraIcon className="size-5" aria-hidden="true" />
        <span>Take photo</span>
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={onChooseLibrary}
        className="flex flex-col items-center justify-center gap-1.5 rounded-xl border bg-card px-3 py-3.5 text-sm font-semibold text-foreground transition-transform hover:bg-muted active:scale-[0.98] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <ImageIcon className="size-5" aria-hidden="true" />
        <span>Choose library</span>
      </button>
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

  const handleFileList = (fileList: FileList | null) => {
    if (fileList === null || fileList.length === 0) return
    onAddFiles(Array.from(fileList))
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

      {photos.length === 0 ? (
        <EmptyPhotosDropzone
          busy={busy}
          onTakePhoto={() => cameraInputRef.current?.click()}
          onChooseLibrary={() => galleryInputRef.current?.click()}
        />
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
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                className="rounded-xl border-dashed"
                onClick={() => cameraInputRef.current?.click()}
              >
                <CameraIcon className="size-4" aria-hidden="true" />
                Take photo
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                className="rounded-xl border-dashed"
                onClick={() => galleryInputRef.current?.click()}
              >
                <ImageIcon className="size-4" aria-hidden="true" />
                Choose library
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
