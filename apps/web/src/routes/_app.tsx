import { createFileRoute, Outlet, redirect } from "@tanstack/react-router"

import { isNotSignedIn, meQuery } from "../lib/api.ts"

const AppPending = () => (
  <main className="flex min-h-dvh items-center justify-center text-muted-foreground">
    <p>Opening Recipe Dock...</p>
  </main>
)

/**
 * Every signed-in route lives under this pathless layout. It renders in the
 * browser only (`ssr: false`); the server sends just the shell and this
 * pending screen. A logged-out visit goes to sign-in and comes back after.
 */
export const Route = createFileRoute("/_app")({
  ssr: false,
  head: () => ({ meta: [{ name: "robots", content: "noindex" }] }),
  beforeLoad: async ({ context, location }) => {
    try {
      return { me: await context.queryClient.ensureQueryData(meQuery) }
    } catch (error) {
      if (isNotSignedIn(error)) {
        throw redirect({ to: "/sign-in", search: { redirect: location.href } })
      }
      throw error
    }
  },
  pendingComponent: AppPending,
  component: Outlet,
})
