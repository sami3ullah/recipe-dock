import { Button } from "@recipe-dock/ui/components/button"
import { Drawing } from "@recipe-dock/ui/components/drawing"
import { Logo } from "@recipe-dock/ui/components/logo"
import { createFileRoute } from "@tanstack/react-router"
import { useState } from "react"

import { ContinueWithGoogle } from "../components/continue-with-google.tsx"

interface SignInSearch {
  readonly redirect?: string
  readonly error?: string
}

/** Only same-origin paths, so a crafted link cannot bounce a Member elsewhere. */
const safeReturnTo = (redirect: string | undefined) =>
  redirect !== undefined && redirect.startsWith("/") && !redirect.startsWith("//")
    ? redirect
    : "/recipes"

const DevQuickSignIn = ({ returnTo }: { readonly returnTo: string }) => {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const handleDevSignIn = async () => {
    setBusy(true)
    setFailed(false)
    try {
      const res = await fetch("/api/auth/test/sign-in", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "x-test-signin-secret": "local-test-signin-secret",
        },
        body: JSON.stringify({
          sub: "dev-aisha",
          name: "Aisha Khan",
          email: "aisha@example.com",
        }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      window.location.assign(returnTo)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-center gap-2 border-t pt-4">
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-11 px-5"
        disabled={busy}
        onClick={() => void handleDevSignIn()}
      >
        {busy ? "Signing in..." : "Sign in as Aisha (Dev)"}
      </Button>
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          Local dev sign-in failed. Make sure the local server is running.
        </p>
      ) : null}
    </div>
  )
}

const SignIn = () => {
  const { redirect, error } = Route.useSearch()
  const returnTo = safeReturnTo(redirect)
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-6 px-6 text-center">
      <Drawing technique="plate" className="h-28 w-[150px] text-draw" />
      <Logo />
      <h1 className="font-serif text-3xl">Every recipe has a story. Keep it.</h1>
      {error === undefined ? null : (
        <p role="alert" className="text-destructive">
          We couldn't sign you in with Google. Please try again.
        </p>
      )}
      <ContinueWithGoogle returnTo={returnTo} />
      {import.meta.env.DEV ? <DevQuickSignIn returnTo={returnTo} /> : null}
    </main>
  )
}

export const Route = createFileRoute("/sign-in")({
  validateSearch: (search: Record<string, unknown>): SignInSearch => ({
    ...(typeof search["redirect"] === "string" ? { redirect: search["redirect"] } : {}),
    ...(typeof search["error"] === "string" ? { error: search["error"] } : {}),
  }),
  head: () => ({ meta: [{ title: "Sign in - Recipe Dock" }] }),
  component: SignIn,
})
