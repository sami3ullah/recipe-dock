/**
 * Cover Photo uploads. The browser resizes a photo into two JPEG copies and
 * uploads them straight to the PhotoStore with presigned URLs that carry
 * the exact type and size; then it confirms the upload, which checks the
 * stored objects. Only a confirmed photo can become a Recipe's Cover Photo.
 *
 * Photos are stored under their owner (`covers/<owner>/<photo>/<copy>.jpg`),
 * so ownership needs no table: a Member can only ever use what is stored
 * under their own name.
 */
import { Effect, Option } from "effect"
import * as Schema from "effect/Schema"

import type { MemberId } from "./member.ts"
import { type CoverPhotoCopy, coverPhotoCopies, coverPhotoType } from "./photo-limits.ts"
import { PhotoStore } from "./ports.ts"
import { PhotoId } from "./recipe.ts"

export const PhotoCopy = Schema.Literals(["large", "small"])

/** What the browser is about to upload: one type for both copies, and each copy's size. */
export const CoverUploadRequest = Schema.Struct({
  contentType: Schema.String,
  sizes: Schema.Struct({ large: Schema.Int, small: Schema.Int }),
})
export type CoverUploadRequest = typeof CoverUploadRequest.Type

/** Where to PUT one copy, and the headers to send with it. */
export const UploadTarget = Schema.Struct({
  url: Schema.String,
  headers: Schema.Record(Schema.String, Schema.String),
})
export type UploadTarget = typeof UploadTarget.Type

export const CoverUpload = Schema.Struct({
  photoId: PhotoId,
  uploads: Schema.Struct({ large: UploadTarget, small: UploadTarget }),
})
export type CoverUpload = typeof CoverUpload.Type

export const ConfirmedPhoto = Schema.Struct({ photoId: PhotoId })

/** The photo isn't one the Cover Photo rules allow: not a JPEG, empty, or too big. */
export class PhotoRefused extends Schema.TaggedError<PhotoRefused>()("PhotoRefused", {
  reason: Schema.Literals(["type", "size"]),
}) {}

/** The photo was never fully uploaded by this Member, or is gone. */
export class PhotoNotUploaded extends Schema.TaggedError<PhotoNotUploaded>()(
  "PhotoNotUploaded",
  {},
) {}

const copies: ReadonlyArray<CoverPhotoCopy> = ["large", "small"]

export const coverPhotoKey = (owner: MemberId, photo: PhotoId, copy: CoverPhotoCopy) =>
  `covers/${owner}/${photo}/${copy}.jpg`

const fits = (copy: CoverPhotoCopy, size: number) =>
  Number.isInteger(size) && size > 0 && size <= coverPhotoCopies[copy].maxBytes

/** Upload URLs for a new Cover Photo's two copies, with type and size signed in. */
export const requestCoverUpload = Effect.fn("requestCoverUpload")(function* (
  member: MemberId,
  request: CoverUploadRequest,
) {
  if (request.contentType !== coverPhotoType) return yield* new PhotoRefused({ reason: "type" })
  if (!copies.every((copy) => fits(copy, request.sizes[copy]))) {
    return yield* new PhotoRefused({ reason: "size" })
  }
  const photos = yield* PhotoStore
  const photoId = PhotoId.make(crypto.randomUUID())
  const target = (copy: CoverPhotoCopy) =>
    photos.uploadTarget(coverPhotoKey(member, photoId, copy), {
      contentType: coverPhotoType,
      size: request.sizes[copy],
    })
  return {
    photoId,
    uploads: { large: yield* target("large"), small: yield* target("small") },
  } satisfies CoverUpload
})

/** Fails unless both copies of `photo` are stored under `owner`, as the rules allow. */
export const requireUploaded = Effect.fn("requireUploaded")(function* (
  owner: MemberId,
  photo: PhotoId,
) {
  const photos = yield* PhotoStore
  const stored = yield* Effect.forEach(copies, (copy) =>
    photos
      .stat(coverPhotoKey(owner, photo, copy))
      .pipe(
        Effect.map(
          (file) =>
            Option.isSome(file) &&
            file.value.contentType === coverPhotoType &&
            fits(copy, file.value.size),
        ),
      ),
  )
  if (!stored.every(Boolean)) yield* Effect.fail(new PhotoNotUploaded())
})

/** Confirms the browser finished uploading both copies. */
export const confirmCoverPhoto = Effect.fn("confirmCoverPhoto")(function* (
  member: MemberId,
  photo: PhotoId,
) {
  yield* requireUploaded(member, photo)
  return { photoId: photo }
})

/** Erases both copies of a Cover Photo. */
export const eraseCoverPhoto = Effect.fn("eraseCoverPhoto")(function* (
  owner: MemberId,
  photo: PhotoId,
) {
  const photos = yield* PhotoStore
  yield* photos.remove(copies.map((copy) => coverPhotoKey(owner, photo, copy)))
})
