import { Effect, Layer } from "effect"

import { type RecipeId, TeaserCache } from "@recipe-dock/domain"

/**
 * Canonical cache key for a Public Recipe's logged-out teaser in Cloudflare's
 * edge Cache API (`caches.default`), independent of request host.
 */
export const teaserCacheKey = (id: RecipeId) =>
  new Request(`https://teaser-cache.recipedock.internal/recipes/${encodeURIComponent(id)}`)

export const getCachedTeaser = async (id: RecipeId): Promise<Response | undefined> => {
  const hit = await caches.default.match(teaserCacheKey(id))
  return hit ?? undefined
}

export const putCachedTeaser = async (id: RecipeId, response: Response): Promise<void> => {
  await caches.default.put(teaserCacheKey(id), response)
}

export const TeaserCacheLive = Layer.succeed(TeaserCache)(
  TeaserCache.of({
    purgeTeaser: (id) =>
      Effect.promise(() => caches.default.delete(teaserCacheKey(id))).pipe(Effect.asVoid),
  }),
)
