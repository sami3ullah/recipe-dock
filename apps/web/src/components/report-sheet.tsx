import { reportLimits, type ReportReason } from "@recipe-dock/domain/report-limits"
import { Button } from "@recipe-dock/ui/components/button"
import { RadioGroup, RadioGroupItem } from "@recipe-dock/ui/components/radio-group"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@recipe-dock/ui/components/sheet"
import { Textarea } from "@recipe-dock/ui/components/textarea"
import { useMutation } from "@tanstack/react-query"
import { type FormEvent, useId, useState } from "react"

import { api, failureOf } from "../lib/api.ts"

const reasonChoices: ReadonlyArray<{
  readonly value: ReportReason
  readonly label: string
  readonly description: string
}> = [
  { value: "spam", label: "Spam", description: "Advertising, links or repetitive junk" },
  { value: "abusive", label: "Abusive", description: "Harassment, hate or personal attacks" },
  { value: "illegal", label: "Illegal", description: "Unlawful or dangerous content" },
  { value: "other", label: "Other", description: "Something else a Moderator should review" },
]

const isReportReason = (value: string | null): value is ReportReason =>
  value === "spam" || value === "abusive" || value === "illegal" || value === "other"

export type ReportTarget =
  | { readonly kind: "recipe"; readonly id: string; readonly label: string }
  | { readonly kind: "comment"; readonly id: string }

/**
 * Sheet for reporting a Public Recipe or a Comment on a Public Recipe.
 * Reporting never hides anything automatically; a Moderator reviews the Report.
 */
export const ReportSheet = ({
  target,
  onClose,
}: {
  readonly target: ReportTarget | null
  readonly onClose: () => void
}) => {
  const reasonId = useId()
  const detailsId = useId()
  const [reason, setReason] = useState<ReportReason>("spam")
  const [details, setDetails] = useState("")
  const [sent, setSent] = useState(false)

  const send = useMutation({
    mutationFn: async () => {
      if (target === null) return
      const payload = {
        reason,
        details: details.trim() === "" ? null : details.trim(),
      }
      if (target.kind === "recipe") {
        await api.moderation.reportRecipe({ params: { recipeId: target.id }, payload })
      } else {
        await api.moderation.reportComment({ params: { commentId: target.id }, payload })
      }
    },
    onSuccess: () => setSent(true),
  })

  const close = () => {
    setReason("spam")
    setDetails("")
    setSent(false)
    send.reset()
    onClose()
  }

  const tooLong = details.length > reportLimits.details

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (tooLong || send.isPending) return
    send.mutate()
  }

  const alreadyReported =
    send.isError &&
    failureOf<"moderation", "reportRecipe", "AlreadyReported">(send.error, "AlreadyReported") !==
      undefined

  return (
    <Sheet open={target !== null} onOpenChange={(open) => (open ? undefined : close())}>
      <SheetContent
        side="bottom"
        className="mx-auto max-w-xl rounded-t-3xl p-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]"
      >
        <SheetHeader className="px-0 pt-0 text-left">
          <SheetTitle className="font-serif text-2xl">
            {target?.kind === "comment" ? "Report comment" : "Report recipe"}
          </SheetTitle>
          <SheetDescription>
            {target?.kind === "recipe"
              ? `Tell a Moderator what is wrong with ${target.label}. Reporting does not hide anything automatically.`
              : "Tell a Moderator what is wrong with this comment. Reporting does not hide anything automatically."}
          </SheetDescription>
        </SheetHeader>

        {sent ? (
          <div className="mt-4 flex flex-col gap-4">
            <p className="text-sm text-foreground">
              Report sent. A Moderator will review it and you will get a notification with the
              outcome.
            </p>
            <div className="flex justify-end">
              <Button type="button" onClick={close}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-4 flex flex-col gap-4">
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium">Reason</legend>
              <RadioGroup
                value={reason}
                onValueChange={(value) => {
                  if (isReportReason(value)) setReason(value)
                }}
                aria-label="Report reason"
              >
                {reasonChoices.map((choice) => (
                  <label
                    key={choice.value}
                    htmlFor={`${reasonId}-${choice.value}`}
                    className="flex cursor-pointer items-start gap-3 rounded-xl border p-3 hover:bg-muted/50"
                  >
                    <RadioGroupItem
                      id={`${reasonId}-${choice.value}`}
                      value={choice.value}
                      className="mt-0.5"
                    />
                    <span className="flex flex-col">
                      <span className="text-sm font-medium">{choice.label}</span>
                      <span className="text-xs text-muted-foreground">{choice.description}</span>
                    </span>
                  </label>
                ))}
              </RadioGroup>
            </fieldset>

            <div className="flex flex-col gap-1.5">
              <label htmlFor={detailsId} className="text-sm font-medium">
                Details <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Textarea
                id={detailsId}
                value={details}
                placeholder="Add any context that helps a Moderator review this"
                aria-invalid={tooLong}
                onChange={(event) => setDetails(event.target.value)}
              />
              <span
                className={
                  tooLong
                    ? "self-end text-xs text-destructive"
                    : "self-end text-xs text-muted-foreground"
                }
              >
                {details.length}/{reportLimits.details}
              </span>
            </div>

            {send.isError ? (
              <p role="alert" className="text-sm text-destructive">
                {alreadyReported
                  ? "You've already reported this."
                  : "We couldn't send that report. Please try again."}
              </p>
            ) : null}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" disabled={tooLong || send.isPending}>
                Send report
              </Button>
            </div>
          </form>
        )}
      </SheetContent>
    </Sheet>
  )
}
