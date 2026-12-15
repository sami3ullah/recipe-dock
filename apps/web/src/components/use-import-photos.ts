import { importLimits } from "@recipe-dock/domain/import-limits"
import { useCallback, useEffect, useRef, useState } from "react"

import { isPdfFile, renderPdfToImages } from "../lib/import-pdf.ts"
import type { PendingPhoto } from "./import-photos-panel.tsx"

interface ExpandedFile {
  readonly file: File
  readonly preEncoded: boolean
}

interface ExpandedFilesResult {
  readonly accepted: ReadonlyArray<ExpandedFile>
  readonly truncated: boolean
  readonly pdfError: boolean
}

const expandIncomingFiles = async (
  incoming: ReadonlyArray<File>,
  maxRemaining: number,
): Promise<ExpandedFilesResult> => {
  const state = await incoming.reduce<
    Promise<{
      accepted: Array<ExpandedFile>
      remaining: number
      truncated: boolean
      pdfError: boolean
    }>
  >(
    async (accPromise, file) => {
      const acc = await accPromise
      if (acc.remaining <= 0) {
        acc.truncated = true
        return acc
      }
      if (isPdfFile(file)) {
        try {
          const rendered = await renderPdfToImages(file, acc.remaining)
          for (const pageFile of rendered.files) {
            acc.accepted.push({ file: pageFile, preEncoded: true })
          }
          acc.remaining -= rendered.files.length
          if (rendered.truncated) acc.truncated = true
        } catch {
          acc.pdfError = true
        }
        return acc
      }
      acc.accepted.push({ file, preEncoded: false })
      acc.remaining -= 1
      return acc
    },
    Promise.resolve({
      accepted: [],
      remaining: maxRemaining,
      truncated: false,
      pdfError: false,
    }),
  )
  return {
    accepted: state.accepted,
    truncated: state.truncated,
    pdfError: state.pdfError,
  }
}

/**
 * Manages the pending photo/PDF page queue and blob URL lifecycle outside React
 * state updaters so StrictMode double-invocations never leak object URLs.
 */
export const useImportPhotos = (onProblem: (message: string | null) => void) => {
  const [photos, setPhotos] = useState<ReadonlyArray<PendingPhoto>>([])
  const [readingPdf, setReadingPdf] = useState(false)
  const photosRef = useRef(photos)
  const activeReadsRef = useRef(0)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      for (const item of photosRef.current) URL.revokeObjectURL(item.previewUrl)
    }
  }, [])

  const appendFiles = useCallback((accepted: ReadonlyArray<ExpandedFile>) => {
    const free = Math.max(0, importLimits.maxPhotos - photosRef.current.length)
    const clamped = accepted.slice(0, free)
    if (clamped.length === 0) return
    const next: Array<PendingPhoto> = clamped.map(({ file, preEncoded }) => ({
      key: crypto.randomUUID(),
      file,
      previewUrl: URL.createObjectURL(file),
      preEncoded,
    }))
    const updated = [...photosRef.current, ...next]
    photosRef.current = updated
    setPhotos(updated)
  }, [])

  const addIncomingFiles = useCallback(
    (incoming: ReadonlyArray<File>) => {
      if (incoming.length === 0) return
      const remaining = importLimits.maxPhotos - photosRef.current.length
      if (remaining <= 0) {
        onProblem(`You can import up to ${importLimits.maxPhotos} pages at a time.`)
        return
      }

      if (!incoming.some(isPdfFile)) {
        const accepted = incoming.slice(0, remaining).map((file) => ({ file, preEncoded: false }))
        onProblem(
          incoming.length > remaining
            ? `Kept the first ${importLimits.maxPhotos} pages (the maximum for one Import).`
            : null,
        )
        appendFiles(accepted)
        return
      }

      activeReadsRef.current += 1
      setReadingPdf(true)
      onProblem(null)
      void (async () => {
        try {
          const { accepted, truncated, pdfError } = await expandIncomingFiles(incoming, remaining)
          if (!mountedRef.current) return
          appendFiles(accepted)
          if (pdfError) {
            onProblem("Couldn't read that PDF. Make sure it isn't password-protected or damaged.")
          } else if (truncated) {
            onProblem(
              `Kept the first ${importLimits.maxPhotos} pages (the maximum for one Import).`,
            )
          }
        } finally {
          activeReadsRef.current = Math.max(0, activeReadsRef.current - 1)
          if (mountedRef.current) setReadingPdf(activeReadsRef.current > 0)
        }
      })()
    },
    [appendFiles, onProblem],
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

  return { photos, readingPdf, addIncomingFiles, removePhoto, movePhoto }
}
