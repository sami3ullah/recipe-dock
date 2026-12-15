import type { QueryClient } from "@tanstack/react-query"
import { redirect } from "@tanstack/react-router"

import { isNotSignedIn, meQuery, pendingDeletionOf, suspendedOf } from "./api.ts"
import { isOnline } from "./online.ts"

/**
 * `beforeLoad` for every signed-in layout: loads the Member, or sends a
 * logged-out visit to sign-in and back here after.
 *
 * Offline, the app trusts the last sign-in from the persisted cache so a cook
 * is never bounced to a sign-in screen they can't use.
 */
export const requireMember = async ({
  context,
  location,
}: {
  readonly context: { readonly queryClient: QueryClient }
  readonly location: { readonly href: string }
}) => {
  const cachedMe = context.queryClient.getQueryData(meQuery.queryKey)

  if (!isOnline()) {
    if (cachedMe !== undefined) return { me: cachedMe }
    throw redirect({ to: "/sign-in", search: { redirect: location.href } })
  }

  try {
    return { me: await context.queryClient.fetchQuery({ ...meQuery, staleTime: 0 }) }
  } catch (error) {
    if (isNotSignedIn(error)) {
      context.queryClient.removeQueries({ queryKey: meQuery.queryKey, exact: true })
      throw redirect({ to: "/sign-in", search: { redirect: location.href } })
    }
    if (suspendedOf(error) !== undefined || pendingDeletionOf(error) !== undefined) {
      context.queryClient.removeQueries({ queryKey: meQuery.queryKey, exact: true })
      throw error
    }
    if (cachedMe !== undefined) return { me: cachedMe }
    throw error
  }
}

/** Signed-in pages are never indexed or cached. */
export const signedInHeaders = () => ({
  "x-robots-tag": "noindex",
  "cache-control": "private, no-store",
})

export const signedInHead = () => ({ meta: [{ name: "robots", content: "noindex" }] })
