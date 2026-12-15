/**
 * Adding a Cover Photo: resize it on the device into the two JPEG copies,
 * upload both straight to storage with the presigned URLs the server signs
 * (type and size signed in), then confirm. Quick even on a mobile connection.
 */
import {
  coverPhotoCopies,
  coverPhotoQuality,
  type CoverPhotoCopy,
  coverPhotoType,
} from "@recipe-dock/domain/photo-limits"

import { api } from "./api.ts"

/** One copy, its long edge at most `edge` pixels (never enlarged). */
const resize = async (image: ImageBitmap, edge: number): Promise<Blob> => {
  const scale = Math.min(1, edge / Math.max(image.width, image.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(image.width * scale))
  canvas.height = Math.max(1, Math.round(image.height * scale))
  const context = canvas.getContext("2d")
  if (context === null) throw new Error("no 2D canvas")
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob === null ? reject(new Error("could not encode JPEG")) : resolve(blob)),
      coverPhotoType,
      coverPhotoQuality,
    )
  })
}

const put = async (
  target: { readonly url: string; readonly headers: Readonly<Record<string, string>> },
  blob: Blob,
) => {
  const res = await fetch(target.url, { method: "PUT", headers: target.headers, body: blob })
  if (!res.ok) throw new Error(`upload failed: ${res.status}`)
}

export interface UploadedCover {
  readonly photoId: string
  /** The large copy, to show at once without fetching it back. */
  readonly preview: Blob
}

/** Resizes, uploads and confirms `file` as a Cover Photo. */
export const uploadCoverPhoto = async (file: File): Promise<UploadedCover> => {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" })
  const copies: ReadonlyArray<CoverPhotoCopy> = ["large", "small"]
  const [large, small] = await Promise.all(
    copies.map((copy) => resize(image, coverPhotoCopies[copy].edge)),
  )
  image.close()
  if (large === undefined || small === undefined) throw new Error("resize failed")
  const { photoId, uploads } = await api.photos.requestCoverUpload({
    payload: { contentType: coverPhotoType, sizes: { large: large.size, small: small.size } },
  })
  await Promise.all([put(uploads.large, large), put(uploads.small, small)])
  await api.photos.confirmCover({ params: { photoId } })
  return { photoId, preview: large }
}
