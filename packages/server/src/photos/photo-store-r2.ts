import { Effect, Layer } from "effect"

import { PhotoStore } from "@recipe-dock/domain"

/**
 * Where a Recipe's photo objects live. Every object belonging to one Recipe
 * (each Cover Photo copy, current or replaced) is keyed under this prefix,
 * so erasing the Recipe can find them all without a list of keys.
 */
export const recipePhotoPrefix = (recipeId: string) => `recipes/${recipeId}/`

/** R2 lists and deletes at most 1,000 keys per call. */
const PAGE = 1000

export const PhotoStoreR2 = (bucket: R2Bucket) => {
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

  return Layer.succeed(PhotoStore)(
    PhotoStore.of({
      deleteRecipePhotos: (recipeId) =>
        deleteUnder(recipePhotoPrefix(recipeId)).pipe(
          Effect.withSpan("PhotoStore.deleteRecipePhotos"),
        ),
    }),
  )
}
