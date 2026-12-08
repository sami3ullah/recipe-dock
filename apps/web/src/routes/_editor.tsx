import { createFileRoute, Outlet } from "@tanstack/react-router"

import { AppPending } from "../components/app-pending.tsx"
import { SignedInError } from "../components/suspended-screen.tsx"
import { requireMember, signedInHead, signedInHeaders } from "../lib/require-member.ts"

/**
 * The Recipe editor's pathless layout: signed in like the app shell, but
 * full screen with its own header (close, progress), so nothing distracts
 * from the one question on screen.
 */
export const Route = createFileRoute("/_editor")({
  ssr: false,
  headers: signedInHeaders,
  head: signedInHead,
  beforeLoad: requireMember,
  pendingComponent: AppPending,
  errorComponent: SignedInError,
  component: Outlet,
})
