import { createFileRoute, Outlet } from "@tanstack/react-router"

import { AppPending } from "../components/app-pending.tsx"
import { AppShell } from "../components/app-shell.tsx"
import { SignedInError } from "../components/suspended-screen.tsx"
import { requireMember, signedInHead, signedInHeaders } from "../lib/require-member.ts"

const App = () => (
  <AppShell>
    <Outlet />
  </AppShell>
)

/**
 * Every signed-in route inside the app shell lives under this pathless
 * layout. It renders in the browser only (`ssr: false`); the server sends
 * just the document and this pending screen. A logged-out visit goes to
 * sign-in and comes back after. Nothing here is ever indexed.
 */
export const Route = createFileRoute("/_app")({
  ssr: false,
  headers: signedInHeaders,
  head: signedInHead,
  beforeLoad: requireMember,
  pendingComponent: AppPending,
  errorComponent: SignedInError,
  component: App,
})
