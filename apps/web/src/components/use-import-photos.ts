import { importLimits } from "@recipe-dock/domain/import-limits"
import { useCallback, useEffect, useRef, useState } from "react"

import type { PendingPhoto } from "./import-photos-panel.tsx"

/**
 * Manages the pending photo queue and blob URL lifecycle outside React state
 * updaters so StrictMode double-invocations never leak object URLs.
 */
export const useImportPhotos = (onProblem: (message: string | null) => void) => {
  const [photos, setPhotos] = useState<ReadonlyArray<PendingPhoto>>([])
  const photosRef = useRef(photos)

  useEffect(
    () => () => {
      for (const item of photosRef.current) URL.revokeObjectURL(item.previewUrl)
    },
    [],
  )

  const addIncomingFiles = useCallback(
    (incoming: ReadonlyArray<File>) => {
      if (incoming.length === 0) return
      const current = photosRef.current
      const remaining = importLimits.maxPhotos - current.length
      if (remaining <= 0) {
        onProblem(`You can import up to ${importLimits.maxPhotos} photos at a time.`)
        return
      }
      const accepted = incoming.slice(0, remaining)
      onProblem(
        incoming.length > remaining
          ? `Kept the first ${importLimits.maxPhotos} photos (the maximum for one Import).`
          : null,
      )
      const next: Array<PendingPhoto> = accepted.map((file) => ({
        key: crypto.randomUUID(),
        file,
        previewUrl: URL.createObjectURL(file),
      }))
      const updated = [...current, ...next]
      photosRef.current = updated
      setPhotos(updated)
    },
    [onProblem],
  )

  const removePhoto = useCallback(
    (key: string) => {
      onProblem(null)
      const target = photosRef.current.find((p) => p.key === key)
      if (target !== undefined) URL.revokeObjectURL(target.previewUrl)
      const updated = photosRef.current.filter((p) => p.key !== key)
      photosRef.current = updated
      setPhotos(updated)
    },
    [onProblem],
  )

  const movePhoto = useCallback((index: number, delta: -1 | 1) => {
    const target = index + delta
    const current = photosRef.current
    const item = current[index]
    const swap = current[target]
    if (item === undefined || swap === undefined) return
    const updated = [...current]
    updated[index] = swap
    updated[target] = item
    photosRef.current = updated
    setPhotos(updated)
  }, [])

  return { photos, addIncomingFiles, removePhoto, movePhoto }
}
