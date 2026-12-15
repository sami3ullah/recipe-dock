import { Button } from "@recipe-dock/ui/components/button"
import { ShieldAlertIcon } from "@recipe-dock/ui/components/icons"
import { Logo } from "@recipe-dock/ui/components/logo"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { api, meQuery, pendingDeletionOf, suspendedOf } from "../lib/api.ts"
import { legal } from "../lib/legal.ts"
import { signOut } from "../lib/sign-out.ts"
import { DataExportCard } from "./data-export-card.tsx"

const formatDate = (millis: number) =>
  new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long", year: "numeric" }).format(
    millis,
  )

/**
 * Error boundary for signed-in layouts:
 * - Shows "Restore it?" when the Member's account is in its 30-day Account Deletion grace period.
 * - Shows the suspension screen (with "Download my data") when suspended.
 * - Shows a plain retry fallback for other errors.
 */
export const SignedInError = ({ error }: { readonly error: unknown }) => {
  const pendingDeletion = pendingDeletionOf(error)
  const suspended = suspendedOf(error)
  const queryClient = useQueryClient()
  const [signingOut, setSigningOut] = useState(false)

  const restoreMutation = useMutation({
    mutationFn: () => api.accountRestore.restore(),
    onSuccess: (profile) => {
      queryClient.setQueryData(meQuery.queryKey, profile)
      void queryClient.invalidateQueries()
      window.location.reload()
    },
  })

  if (pendingDeletion !== undefined) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center gap-6 px-6 py-10 text-center">
        <Logo />
        <div className="flex flex-col gap-2">
          <h1 className="font-serif text-3xl">Your account is scheduled for deletion</h1>
          <p className="text-sm text-muted-foreground">
            Your recipes, comments, and profile are hidden from everyone else. Everything will be
            permanently erased on{" "}
            <strong className="font-medium text-foreground">
              {formatDate(pendingDeletion.eraseAt)}
            </strong>
            .
          </p>
        </div>
        <p className="text-sm text-muted-foreground">
          Changed your mind? Restoring brings everything back except Group Admin roles (and any
          single-member Groups that were deleted).
        </p>
        {restoreMutation.isError ? (
          <p role="alert" className="text-sm text-destructive">
            We couldn’t restore your account right now. Please try again.
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button
            type="button"
            size="lg"
            className="h-11 px-6"
            disabled={restoreMutation.isPending}
            onClick={() => restoreMutation.mutate()}
          >
            {restoreMutation.isPending ? "Restoring…" : "Restore it?"}
          </Button>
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
        </div>
      </main>
    )
  }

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
      <section
        aria-label="Download your data"
        className="w-full rounded-2xl border bg-card p-5 text-left"
      >
        <h2 className="mb-3 font-serif text-xl text-foreground">Your data</h2>
        <DataExportCard />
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
