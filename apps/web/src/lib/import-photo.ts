/**
 * Resizing and uploading Import photos: each photo is resized on the device
 * (2560 px long edge, JPEG 82%, never enlarged), uploaded straight to R2 via
 * its presigned URL, and confirmed before creating the Import.
 */
import { importLimits, importPhotoType } from "@recipe-dock/domain/import-limits"

import { api } from "./api.ts"

const resizeForImport = async (file: File): Promise<Blob> => {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" })
  try {
    const scale = Math.min(1, importLimits.photoEdge / Math.max(image.width, image.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const context = canvas.getContext("2d")
    if (context === null) throw new Error("no 2D canvas")
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob === null ? reject(new Error("could not encode JPEG")) : resolve(blob)),
        importPhotoType,
        importLimits.photoQuality,
      )
    })
  } finally {
    image.close()
  }
}

/** Resizes, uploads to R2, and confirms one Import photo; returns its PhotoId. */
export const uploadOriginalPhoto = async (file: File): Promise<string> => {
  const blob = await resizeForImport(file)
  const { photoId, upload } = await api.imports.requestOriginalPhotoUpload({
    payload: { contentType: importPhotoType, size: blob.size },
  })
  const res = await fetch(upload.url, {
    method: "PUT",
    headers: upload.headers,
    body: blob,
  })
  if (!res.ok) throw new Error(`upload failed: ${res.status}`)
  await api.imports.confirmOriginalPhoto({ params: { photoId } })
  return photoId
}
