import type { QueryClient } from "@tanstack/react-query"
import { redirect } from "@tanstack/react-router"

import { isNotSignedIn, meQuery } from "./api.ts"

/**
 * `beforeLoad` for every signed-in layout: loads the Member, or sends a
 * logged-out visit to sign-in and back here after.
 */
export const requireMember = async ({
  context,
  location,
}: {
  readonly context: { readonly queryClient: QueryClient }
  readonly location: { readonly href: string }
}) => {
  try {
    return { me: await context.queryClient.ensureQueryData(meQuery) }
  } catch (error) {
    if (isNotSignedIn(error)) {
      throw redirect({ to: "/sign-in", search: { redirect: location.href } })
    }
    throw error
  }
}

/** Signed-in pages are never indexed or cached. */
export const signedInHeaders = () => ({
  "x-robots-tag": "noindex",
  "cache-control": "private, no-store",
})

export const signedInHead = () => ({ meta: [{ name: "robots", content: "noindex" }] })
