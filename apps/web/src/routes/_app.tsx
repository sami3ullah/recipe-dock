import { createFileRoute, Outlet, redirect } from "@tanstack/react-router"

import { AppShell } from "../components/app-shell.tsx"
import { isNotSignedIn, meQuery } from "../lib/api.ts"

const AppPending = () => (
  <main className="flex min-h-dvh items-center justify-center text-muted-foreground">
    <p>Opening Recipe Dock...</p>
  </main>
)

const App = () => (
  <AppShell>
    <Outlet />
  </AppShell>
)

/**
 * Every signed-in route lives under this pathless layout, inside the app
 * shell. It renders in the browser only (`ssr: false`); the server sends just
 * the document and this pending screen. A logged-out visit goes to sign-in
 * and comes back after. Nothing here is ever indexed.
 */
export const Route = createFileRoute("/_app")({
  ssr: false,
  headers: () => ({ "x-robots-tag": "noindex", "cache-control": "private, no-store" }),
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
  component: App,
})
