import type { Page, Response } from "@playwright/test"

/**
 * Matches `QUERY_CACHE_KEY` in `apps/web/src/lib/offline-cache.ts`.
 *
 * `attachOfflinePersistence` synchronously hydrates `rd-query-cache-v1` on page
 * load and writes updates on a 150ms debounce. In online E2E tests, calling raw
 * `page.reload()` right after a mutation or another user's action can hydrate a
 * stale pre-mutation snapshot before the network refetch finishes (or skip the
 * refetch entirely for queries with `staleTime > 0`). Clearing this key before
 * an online reload makes reloads deterministic while leaving offline persistence
 * intact for `offline.spec.ts` (which intentionally uses raw `page.reload()`).
 */
const QUERY_CACHE_KEY = "rd-query-cache-v1"

export type ApiResponseMatcher =
  | string
  | RegExp
  | {
      readonly url: string | RegExp
      readonly method?: string
      readonly ok?: boolean
    }
  | ((response: Response) => boolean)

const matchesUrl = (url: string, pattern: string | RegExp): boolean =>
  typeof pattern === "string" ? url.includes(pattern) : pattern.test(url)

const toPredicate = (matcher: ApiResponseMatcher): ((response: Response) => boolean) => {
  if (typeof matcher === "function") return matcher
  if (typeof matcher === "string" || matcher instanceof RegExp) {
    return (response) => matchesUrl(response.url(), matcher) && response.ok()
  }
  const expectedMethod = matcher.method?.toUpperCase()
  const requireOk = matcher.ok ?? true
  return (response) => {
    if (!matchesUrl(response.url(), matcher.url)) return false
    if (expectedMethod !== undefined && response.request().method() !== expectedMethod) {
      return false
    }
    return requireOk ? response.ok() : true
  }
}

/**
 * Registers a response listener before running `trigger` and resolves once the
 * matching API response completes, preventing races where a mutation is still
 * in flight when the test navigates or reloads.
 */
export const waitForApiResponse = async (
  page: Page,
  matcher: ApiResponseMatcher,
  trigger: () => Promise<void>,
): Promise<Response> => {
  const responsePromise = page.waitForResponse(toPredicate(matcher))
  await trigger()
  return responsePromise
}

/**
 * Clears the persisted TanStack Query cache so the next online reload renders
 * fresh server state instead of hydrating a stale localStorage snapshot.
 */
export const clearPersistedQueryCache = async (page: Page): Promise<void> => {
  await page.evaluate((key) => {
    window.localStorage.removeItem(key)
  }, QUERY_CACHE_KEY)
}

/** Clears the persisted query cache and reloads the page for deterministic online assertions. */
export const reloadFresh = async (page: Page): Promise<void> => {
  await clearPersistedQueryCache(page)
  await page.reload()
}

/**
 * Awaits a mutating API response triggered by `trigger`, clears the persisted
 * query cache, and reloads the page so post-reload assertions see fresh server state.
 */
export const reloadAfterMutation = async (
  page: Page,
  matcher: ApiResponseMatcher,
  trigger: () => Promise<void>,
): Promise<Response> => {
  const response = await waitForApiResponse(page, matcher, trigger)
  await reloadFresh(page)
  return response
}
