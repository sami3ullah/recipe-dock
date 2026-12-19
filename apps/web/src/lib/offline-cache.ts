import {
  type OfflineRecipeEntry,
  recordOpenedRecipe,
  removeOfflineRecipe,
  retainedOfflineRecipeIds,
} from "@recipe-dock/domain"
import {
  type DehydratedState,
  dehydrate,
  hydrate,
  type Query,
  type QueryClient,
} from "@tanstack/react-query"
import type { PersistedClient } from "@tanstack/react-query-persist-client"

import { isNoAccess, isNotFound, type RecipeDetail, recipeQuery } from "./api.ts"
import { isOnline } from "./online.ts"
import { queryKeys } from "./query-keys.ts"

const QUERY_CACHE_KEY = "rd-query-cache-v1"
const RECENTS_KEY = "rd-offline-recipes-v1"
const CACHE_BUSTER = "v1"
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 30 // 30 days

const isRecentEntry = (value: unknown): value is OfflineRecipeEntry => {
  if (typeof value !== "object" || value === null) return false
  if (!("recipeId" in value) || typeof value.recipeId !== "string") return false
  if (!("openedAt" in value) || typeof value.openedAt !== "number") return false
  if (!("linkedRecipeIds" in value) || !Array.isArray(value.linkedRecipeIds)) return false
  return value.linkedRecipeIds.every((id) => typeof id === "string")
}

export const loadRecentRecipes = (): ReadonlyArray<OfflineRecipeEntry> => {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(RECENTS_KEY)
    if (raw === null) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isRecentEntry)
  } catch {
    return []
  }
}

const saveRecentRecipes = (entries: ReadonlyArray<OfflineRecipeEntry>): void => {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(RECENTS_KEY, JSON.stringify(entries))
  } catch {
    // Storage full or unavailable.
  }
}

const recipeIdFromQueryKey = (queryKey: readonly unknown[]): string | null => {
  if (queryKey[0] !== "recipes") return null
  if (
    (queryKey[1] === "detail" || queryKey[1] === "engagement" || queryKey[1] === "comments") &&
    typeof queryKey[2] === "string"
  ) {
    return queryKey[2]
  }
  return null
}

const shouldPersistQuery = (query: Query, retainedIds: ReadonlySet<string>): boolean => {
  if (query.state.status !== "success") return false
  const key = query.queryKey
  const head = key[0]
  if (head === "me") return true
  if (head === "notifications" || head === "members") return true
  if (head === "groups") return true
  if (head === "recipes") {
    const sub = key[1]
    if (sub === "mine" || sub === "favorites" || sub === "public" || sub === "deleted") {
      return true
    }
    const recipeId = recipeIdFromQueryKey(key)
    if (recipeId !== null) return retainedIds.has(recipeId)
  }
  return false
}

const isDehydratedState = (value: unknown): value is DehydratedState =>
  typeof value === "object" && value !== null && "queries" in value && Array.isArray(value.queries)

const restoreSync = (): PersistedClient | null => {
  try {
    const raw = window.localStorage.getItem(QUERY_CACHE_KEY)
    if (raw === null) return null
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== "object" || parsed === null) return null
    if (!("buster" in parsed) || parsed.buster !== CACHE_BUSTER) return null
    if (!("timestamp" in parsed) || typeof parsed.timestamp !== "number") return null
    if (Date.now() - parsed.timestamp > MAX_AGE_MS) return null
    if (!("clientState" in parsed) || !isDehydratedState(parsed.clientState)) return null
    return {
      buster: parsed.buster,
      timestamp: parsed.timestamp,
      clientState: parsed.clientState,
    }
  } catch {
    return null
  }
}

const persistNow = (queryClient: QueryClient): void => {
  if (typeof window === "undefined") return
  // Never persist on logged-out pages or after sign-out wiped the cache.
  if (queryClient.getQueryData(queryKeys.me.all) === undefined) return
  const retained = retainedOfflineRecipeIds(loadRecentRecipes())
  const clientState = dehydrate(queryClient, {
    shouldDehydrateQuery: (query) => shouldPersistQuery(query, retained),
  })
  const payload: PersistedClient = {
    timestamp: Date.now(),
    buster: CACHE_BUSTER,
    clientState,
  }
  try {
    window.localStorage.setItem(QUERY_CACHE_KEY, JSON.stringify(payload))
  } catch {
    // Storage full or unavailable.
  }
}

/**
 * Restores persisted queries synchronously on startup and subscribes to
 * persist updates and immediately purge any Recipe that returns 403/404.
 */
export const attachOfflinePersistence = (queryClient: QueryClient): void => {
  if (typeof window === "undefined") return

  const restored = restoreSync()
  if (restored !== null) {
    hydrate(queryClient, restored.clientState)
  }

  let persistTimer: ReturnType<typeof setTimeout> | null = null
  const schedulePersist = () => {
    if (persistTimer !== null) clearTimeout(persistTimer)
    persistTimer = setTimeout(() => {
      persistTimer = null
      persistNow(queryClient)
    }, 150)
  }

  queryClient.getQueryCache().subscribe((event) => {
    if (event.type === "updated" && event.action.type === "error") {
      const key = event.query.queryKey
      if (key[0] === "recipes" && key[1] === "detail" && typeof key[2] === "string") {
        const error = event.action.error
        if (isNotFound(error) || isNoAccess(error)) {
          // Purge the offline copy without removing the active errored detail query
          // (removing an observed query triggers an immediate refetch loop).
          const recipeId = key[2]
          saveRecentRecipes(removeOfflineRecipe(loadRecentRecipes(), recipeId))
          queryClient.removeQueries({
            queryKey: queryKeys.recipes.engagement(recipeId),
            exact: true,
          })
          queryClient.removeQueries({
            queryKey: queryKeys.recipes.comments(recipeId),
            exact: true,
          })
          persistNow(queryClient)
          return
        }
      }
    }
    if (
      event.type === "updated" &&
      event.action.type === "success" &&
      queryClient.getQueryData(queryKeys.me.all) !== undefined
    ) {
      schedulePersist()
    }
  })
}

/**
 * Records a Recipe as recently opened (keeping the 20 most recent plus their
 * direct Linked Recipes), prunes evicted Recipes from cache, prefetches
 * direct Linked Recipes while online, and persists the cache immediately.
 */
export const recordRecipeOpened = (queryClient: QueryClient, detail: RecipeDetail): void => {
  if (typeof window === "undefined") return
  const linkedRecipeIds = detail.linkedRecipes
    .filter((link) => link.access === "full")
    .map((link) => link.id)
  const next = recordOpenedRecipe(loadRecentRecipes(), {
    recipeId: detail.recipe.id,
    openedAt: Date.now(),
    linkedRecipeIds,
  })
  saveRecentRecipes(next)

  const retained = retainedOfflineRecipeIds(next)
  for (const query of queryClient.getQueryCache().getAll()) {
    const id = recipeIdFromQueryKey(query.queryKey)
    if (id !== null && !retained.has(id)) {
      queryClient.removeQueries({ queryKey: query.queryKey, exact: true })
    }
  }

  persistNow(queryClient)

  if (isOnline()) {
    for (const linkedId of linkedRecipeIds) {
      void queryClient.prefetchQuery(recipeQuery(linkedId)).then(() => persistNow(queryClient))
    }
  }
}

/**
 * Deletes a Recipe's offline copy immediately (e.g., when a refresh says it's
 * gone or no longer visible, or when its owner deletes it).
 */
export const forgetOfflineRecipe = (queryClient: QueryClient, recipeId: string): void => {
  if (typeof window === "undefined") return
  const next = removeOfflineRecipe(loadRecentRecipes(), recipeId)
  saveRecentRecipes(next)
  queryClient.removeQueries({ queryKey: queryKeys.recipes.detail(recipeId), exact: true })
  queryClient.removeQueries({ queryKey: queryKeys.recipes.engagement(recipeId), exact: true })
  queryClient.removeQueries({ queryKey: queryKeys.recipes.comments(recipeId), exact: true })
  persistNow(queryClient)
}
