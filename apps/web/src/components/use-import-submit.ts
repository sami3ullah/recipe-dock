import { importLimits } from "@recipe-dock/domain/import-limits"
import { useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"

import { api, failureOf } from "../lib/api.ts"
import { uploadOriginalPhoto } from "../lib/import-photo.ts"
import { isOnline, OFFLINE_WRITE_MESSAGE } from "../lib/online.ts"
import type { PendingPhoto } from "./import-photos-panel.tsx"

interface UseImportSubmitOptions {
  readonly onProblem: (message: string | null) => void
  readonly onSubmitted?: (() => void) | undefined
  readonly onBusyChange?: ((busy: boolean) => void) | undefined
}

export const useImportSubmit = ({
  onProblem,
  onSubmitted,
  onBusyChange,
}: UseImportSubmitOptions) => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [statusNote, setStatusNote] = useState<string | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    onBusyChange?.(busy)
  }, [busy, onBusyChange])

  const finishSubmit = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["imports", "mine"] }),
      queryClient.invalidateQueries({ queryKey: ["recipes", "mine"] }),
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
    ])
    if (!mountedRef.current) return
    onSubmitted?.()
    void navigate({ to: "/recipes" })
  }

  const submitText = async (text: string) => {
    if (!isOnline()) {
      onProblem(OFFLINE_WRITE_MESSAGE)
      return
    }
    const trimmed = text.trim()
    if (trimmed === "") {
      onProblem("Paste a recipe before importing.")
      return
    }
    if (trimmed.length > importLimits.maxTextChars) {
      onProblem(`Keep pasted text under ${importLimits.maxTextChars.toLocaleString()} characters.`)
      return
    }
    setBusy(true)
    onProblem(null)
    setStatusNote("Starting your Import...")
    try {
      await api.imports.create({ payload: { kind: "text", text: trimmed } })
      await finishSubmit()
    } catch (error) {
      if (!mountedRef.current) return
      const invalid = failureOf<"imports", "create", "ImportInvalidInput">(
        error,
        "ImportInvalidInput",
      )
      onProblem(
        invalid?.reason === "text_too_long"
          ? `Keep pasted text under ${importLimits.maxTextChars.toLocaleString()} characters.`
          : "Couldn't start that Import. Please try again.",
      )
    } finally {
      if (mountedRef.current) {
        setBusy(false)
        setStatusNote(null)
      }
    }
  }

  const submitPhotos = async (photos: ReadonlyArray<PendingPhoto>) => {
    if (!isOnline()) {
      onProblem(OFFLINE_WRITE_MESSAGE)
      return
    }
    if (photos.length < importLimits.minPhotos) {
      onProblem("Add at least one photo before importing.")
      return
    }
    setBusy(true)
    onProblem(null)
    setStatusNote(
      photos.length === 1
        ? "Resizing and uploading your photo..."
        : `Resizing and uploading ${photos.length} photos...`,
    )
    try {
      const photoIds = await Promise.all(photos.map((item) => uploadOriginalPhoto(item.file)))
      if (mountedRef.current) setStatusNote("Starting your Import...")
      await api.imports.create({ payload: { kind: "photos", photoIds } })
      await finishSubmit()
    } catch {
      if (mountedRef.current) onProblem("Couldn't upload your photos. Please try again.")
    } finally {
      if (mountedRef.current) {
        setBusy(false)
        setStatusNote(null)
      }
    }
  }

  return { busy, statusNote, submitText, submitPhotos }
}
