import { Drawing } from "@recipe-dock/ui/components/drawing"
import { Logo } from "@recipe-dock/ui/components/logo"
import { createFileRoute } from "@tanstack/react-router"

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

const SignIn = () => {
  const { redirect, error } = Route.useSearch()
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
      <ContinueWithGoogle returnTo={safeReturnTo(redirect)} />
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
