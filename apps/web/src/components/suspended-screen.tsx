import { Button } from "@recipe-dock/ui/components/button"
import { ShieldAlertIcon } from "@recipe-dock/ui/components/icons"
import { Logo } from "@recipe-dock/ui/components/logo"
import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { suspendedOf } from "../lib/api.ts"
import { legal } from "../lib/legal.ts"
import { signOut } from "../lib/sign-out.ts"

const formatDate = (millis: number) =>
  new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long", year: "numeric" }).format(
    millis,
  )

/**
 * Error boundary for signed-in layouts: shows the suspension screen when the
 * Member's account is suspended, and a plain retry fallback for other errors.
 */
export const SignedInError = ({ error }: { readonly error: unknown }) => {
  const suspended = suspendedOf(error)
  const queryClient = useQueryClient()
  const [signingOut, setSigningOut] = useState(false)

  if (suspended === undefined) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <Logo />
        <h1 className="font-serif text-2xl">Something went wrong</h1>
        <p className="text-sm text-muted-foreground">
          We couldn't open your account right now. Please try again.
        </p>
        <Button type="button" onClick={() => window.location.reload()}>
          Try again
        </Button>
      </main>
    )
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center gap-6 px-6 py-10 text-center">
      <Logo />
      <div className="flex size-12 items-center justify-center rounded-full bg-warning-soft text-warning">
        <ShieldAlertIcon className="size-6" aria-hidden="true" />
      </div>
      <div className="flex flex-col gap-2">
        <h1 className="font-serif text-3xl">Your account has been suspended</h1>
        <p className="text-sm text-muted-foreground">
          Your recipes and profile are hidden from other members.
        </p>
      </div>
      <section
        aria-label="Suspension reason"
        className="w-full rounded-2xl border bg-card p-5 text-left"
      >
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Reason
        </p>
        <p className="mt-1 text-base text-foreground">{suspended.reason}</p>
      </section>
      <p className="text-sm text-muted-foreground">
        You can still download your data until{" "}
        <strong className="font-medium text-foreground">{formatDate(suspended.removeAt)}</strong>{" "}
        (30 days from suspension), after which your account and data will be removed. If you have
        questions, write to{" "}
        <a
          href={`mailto:${legal.contactEmail}`}
          className="font-medium text-foreground underline underline-offset-4"
        >
          {legal.contactEmail}
        </a>
        .
      </p>
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-11 px-6"
        disabled={signingOut}
        onClick={() => {
          setSigningOut(true)
          void signOut(queryClient).catch(() => setSigningOut(false))
        }}
      >
        Sign out
      </Button>
    </main>
  )
}
