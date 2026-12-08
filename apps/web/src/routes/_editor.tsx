import { createFileRoute, Outlet } from "@tanstack/react-router"
import { useEffect } from "react"

import { AppPending } from "../components/app-pending.tsx"
import { SignedInError } from "../components/suspended-screen.tsx"
import { ensureServiceWorker } from "../lib/pwa.ts"
import { requireMember, signedInHead, signedInHeaders } from "../lib/require-member.ts"

const EditorLayout = () => {
  useEffect(() => {
    ensureServiceWorker()
  }, [])
  return <Outlet />
}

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
  component: EditorLayout,
})
