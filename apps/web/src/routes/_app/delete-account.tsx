import { matchesDeleteConfirmation } from "@recipe-dock/domain/account-limits"
import { Button, buttonVariants } from "@recipe-dock/ui/components/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@recipe-dock/ui/components/field"
import { Input } from "@recipe-dock/ui/components/input"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { type FormEvent, useState } from "react"

import { PageTitle } from "../../components/app-shell.tsx"
import { api } from "../../lib/api.ts"
import { wipeDeviceData } from "../../lib/device-data.ts"

const DeleteAccount = () => {
  const queryClient = useQueryClient()
  const [confirmation, setConfirmation] = useState("")
  const [mismatch, setMismatch] = useState(false)

  const deleteMutation = useMutation({
    mutationFn: () => api.members.deleteAccount({ payload: { confirmation } }),
    onSuccess: async () => {
      await api.auth.signOut().catch(() => undefined)
      queryClient.clear()
      await wipeDeviceData()
      window.location.assign("/")
    },
    onError: () => {
      setMismatch(true)
    },
  })

  const canSubmit = matchesDeleteConfirmation(confirmation) && !deleteMutation.isPending

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!matchesDeleteConfirmation(confirmation)) {
      setMismatch(true)
      return
    }
    setMismatch(false)
    deleteMutation.mutate()
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <PageTitle>Delete my account</PageTitle>
        <Link to="/settings" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          Back to Settings
        </Link>
      </div>

      <section className="flex flex-col gap-4 rounded-2xl border bg-card p-5 text-sm text-muted-foreground">
        <h2 className="font-serif text-xl text-foreground">What happens when you leave</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong className="font-medium text-foreground">30-day grace period:</strong> Your
            recipes, comments, and profile disappear for everyone immediately, and you are signed
            out right away. Signing in within 30 days will offer to restore your account.
          </li>
          <li>
            <strong className="font-medium text-foreground">Full erasure after 30 days:</strong> All
            of your recipes (including drafts and recently deleted), cover photos, originals, likes,
            favorites, notifications, and closed reports are permanently erased. Replied-to comments
            stay only as an anonymous placeholder, and open reports you filed remain without your
            name.
          </li>
          <li>
            <strong className="font-medium text-foreground">Group Admin handover:</strong> Any Group
            where you are Group Admin passes immediately to the longest-standing member. If you
            restore your account later, Group Admin roles do not return. Groups with no other
            members are deleted immediately.
          </li>
          <li>
            <strong className="font-medium text-foreground">Want a copy first?</strong> You can{" "}
            <Link
              to="/settings"
              className="font-medium text-foreground underline underline-offset-4"
            >
              download your data in Settings
            </Link>{" "}
            before deleting your account.
          </li>
        </ul>
      </section>

      <form
        onSubmit={onSubmit}
        noValidate
        className="flex flex-col gap-4 rounded-2xl border border-destructive/30 bg-card p-5"
      >
        <Field data-invalid={mismatch ? true : undefined}>
          <FieldLabel htmlFor="delete-confirmation">
            Type &ldquo;delete&rdquo; to confirm
          </FieldLabel>
          <Input
            id="delete-confirmation"
            value={confirmation}
            onChange={(event) => {
              setConfirmation(event.currentTarget.value)
              setMismatch(false)
            }}
            placeholder="delete"
            autoComplete="off"
            className="h-10 max-w-xs"
          />
          {mismatch ? (
            <FieldError>Type &ldquo;delete&rdquo; exactly to confirm.</FieldError>
          ) : (
            <FieldDescription>You will be signed out immediately on all devices.</FieldDescription>
          )}
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            variant="destructive"
            size="lg"
            className="h-10 px-5"
            disabled={!canSubmit}
          >
            {deleteMutation.isPending ? "Deleting…" : "Delete my account"}
          </Button>
          <Link to="/settings" className={buttonVariants({ variant: "outline", size: "lg" })}>
            Cancel
          </Link>
        </div>
      </form>
    </div>
  )
}

export const Route = createFileRoute("/_app/delete-account")({
  head: () => ({ meta: [{ title: "Delete my account - Recipe Dock" }] }),
  component: DeleteAccount,
})
