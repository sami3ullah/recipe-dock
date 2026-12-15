import { Effect, Layer, Option, Schema } from "effect"

import { PhotoStore } from "@recipe-dock/domain"

import { presignUrl } from "./presign.ts"

/**
 * Where a Recipe's photo objects live when keyed by Recipe id, so erasing
 * the Recipe can find them all without a list of keys.
 */
export const recipePhotoPrefix = (recipeId: string) => `recipes/${recipeId}/`

/** R2 lists and deletes at most 1,000 keys per call. */
const PAGE = 1000

/** How long a presigned upload URL stays valid. */
const UPLOAD_SECONDS = 10 * 60

/** The S3 credentials Alchemy binds for the PHOTOS bucket (`Cloudflare.R2.S3Credentials`). */
const S3Credentials = Schema.fromJsonString(
  Schema.Struct({
    endpoint: Schema.String,
    bucketName: Schema.String,
    region: Schema.String,
    accessKeyId: Schema.String,
    secretAccessKey: Schema.String,
  }),
)

const encodeKey = (key: string) => key.split("/").map(encodeURIComponent).join("/")

/**
 * PhotoStore on R2. Uploads are presigned against R2's S3 API (the local R2
 * under `alchemy dev`) with `content-type` and `content-length` signed in;
 * reads and erasing go through the Worker's R2 binding.
 */
export const PhotoStoreR2 = (bucket: R2Bucket, s3Json: string) => {
  /** Deletes one page of objects under `prefix`, then the pages after it. */
  const deleteUnder = (prefix: string, cursor?: string): Effect.Effect<void> =>
    Effect.tryPromise(async () => {
      const page = await bucket.list({
        prefix,
        limit: PAGE,
        ...(cursor === undefined ? {} : { cursor }),
      })
      const keys = page.objects.map(({ key }) => key)
      if (keys.length > 0) await bucket.delete(keys)
      return page.truncated ? page.cursor : undefined
    }).pipe(
      Effect.orDie,
      Effect.flatMap((next) => (next === undefined ? Effect.void : deleteUnder(prefix, next))),
    )

  return Layer.effect(
    PhotoStore,
    Effect.gen(function* () {
      const s3 = yield* Schema.decodeUnknownEffect(S3Credentials)(s3Json).pipe(Effect.orDie)

      return PhotoStore.of({
        uploadTarget: (key, { contentType, size }) =>
          Effect.promise(() =>
            presignUrl({
              method: "PUT",
              url: `${s3.endpoint}/${encodeURIComponent(s3.bucketName)}/${encodeKey(key)}`,
              headers: { "content-type": contentType, "content-length": String(size) },
              region: s3.region,
              accessKeyId: s3.accessKeyId,
              secretAccessKey: s3.secretAccessKey,
              // Signing time is R2's concern, not a domain rule: real time, not the Clock port.
              date: new Date(),
              expiresIn: UPLOAD_SECONDS,
            }),
          ).pipe(Effect.map((url) => ({ url, headers: { "content-type": contentType } }))),

        stat: (key) =>
          Effect.promise(() => bucket.head(key)).pipe(
            Effect.map((object) =>
              object === null
                ? Option.none()
                : Option.some({
                    contentType: object.httpMetadata?.contentType ?? "",
                    size: object.size,
                  }),
            ),
          ),

        read: (key) =>
          Effect.promise(() => bucket.get(key)).pipe(
            Effect.map((object) =>
              object === null
                ? Option.none()
                : Option.some({
                    contentType: object.httpMetadata?.contentType ?? "",
                    size: object.size,
                    body: object.body,
                  }),
            ),
          ),

        put: (key, body, contentType) =>
          Effect.promise(() => bucket.put(key, body, { httpMetadata: { contentType } })).pipe(
            Effect.asVoid,
          ),

        remove: (keys) =>
          keys.length === 0 ? Effect.void : Effect.promise(() => bucket.delete([...keys])),

        deleteRecipePhotos: (recipeId) =>
          deleteUnder(recipePhotoPrefix(recipeId)).pipe(
            Effect.withSpan("PhotoStore.deleteRecipePhotos"),
          ),
      })
    }),
  )
}
