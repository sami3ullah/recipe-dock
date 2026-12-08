import { createFileRoute, Outlet } from "@tanstack/react-router"

import { AppPending } from "../components/app-pending.tsx"
import { SignedInError } from "../components/suspended-screen.tsx"
import { requireMember, signedInHead, signedInHeaders } from "../lib/require-member.ts"

/**
 * Cook Mode's pathless layout: signed in like the app shell, full screen
 * without navigation chrome or toasts.
 */
export const Route = createFileRoute("/_cook")({
  ssr: false,
  headers: signedInHeaders,
  head: signedInHead,
  beforeLoad: requireMember,
  pendingComponent: AppPending,
  errorComponent: SignedInError,
  component: Outlet,
})
