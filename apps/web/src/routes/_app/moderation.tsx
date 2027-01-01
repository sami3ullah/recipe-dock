import { reportLimits } from "@recipe-dock/domain/report-limits"
import { Badge } from "@recipe-dock/ui/components/badge"
import { Button } from "@recipe-dock/ui/components/button"
import { Textarea } from "@recipe-dock/ui/components/textarea"
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { type FormEvent, useId, useState } from "react"

import { PageTitle } from "../../components/app-shell.tsx"
import { MemberLink } from "../../components/member-link.tsx"
import {
  api,
  isNoAccess,
  meQuery,
  moderationQueueQuery,
  type ReportQueueItem,
} from "../../lib/api.ts"
import { queryKeys } from "../../lib/query-keys.ts"

const dateText = (millis: number) =>
  new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(
    millis,
  )

const ReasonForm = ({
  label,
  submitLabel,
  danger = false,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  readonly label: string
  readonly submitLabel: string
  readonly danger?: boolean
  readonly busy: boolean
  readonly error: boolean
  readonly onSubmit: (reason: string) => void
  readonly onCancel: () => void
}) => {
  const id = useId()
  const [reason, setReason] = useState("")
  const trimmed = reason.trim()
  const tooLong = reason.length > reportLimits.reason

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (trimmed === "" || tooLong || busy) return
    onSubmit(trimmed)
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 rounded-xl bg-sunken p-3">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Textarea
        id={id}
        value={reason}
        placeholder="Write a clear reason shown to the member"
        aria-invalid={tooLong}
        onChange={(event) => setReason(event.target.value)}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={tooLong ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
          {reason.length}/{reportLimits.reason}
        </span>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={danger ? "destructive" : "default"}
            size="sm"
            disabled={trimmed === "" || tooLong || busy}
          >
            {submitLabel}
          </Button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          That didn't go through. Please try again.
        </p>
      ) : null}
    </form>
  )
}

const QueueCard = ({
  item,
  currentMemberId,
}: {
  readonly item: ReportQueueItem
  readonly currentMemberId: string
}) => {
  const queryClient = useQueryClient()
  const [action, setAction] = useState<"none" | "hide" | "suspend">("none")

  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.moderation.queueAll() })

  const dismiss = useMutation({
    mutationFn: () => api.moderation.dismiss({ params: { reportId: item.report.id } }),
    onSuccess: refresh,
  })

  const hide = useMutation({
    mutationFn: (reason: string) =>
      api.moderation.hide({ params: { reportId: item.report.id }, payload: { reason } }),
    onSuccess: async () => {
      setAction("none")
      await refresh()
    },
  })

  const restore = useMutation({
    mutationFn: () => api.moderation.restore({ params: { reportId: item.report.id } }),
    onSuccess: refresh,
  })

  const suspend = useMutation({
    mutationFn: (reason: string) => {
      if (item.targetAuthor === null) throw new Error("No target author")
      return api.moderation.suspend({
        params: { memberId: item.targetAuthor.id },
        payload: { reason },
      })
    },
    onSuccess: async () => {
      setAction("none")
      await refresh()
    },
  })

  const { report } = item
  const canSuspend =
    item.targetAuthor !== null &&
    !item.targetAuthorSuspended &&
    item.targetAuthor.id !== currentMemberId

  return (
    <li className="flex flex-col gap-3 rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">{report.targetKind === "recipe" ? "Recipe" : "Comment"}</Badge>
        <Badge variant="outline">{report.reason}</Badge>
        <Badge variant={report.status === "open" ? "default" : "secondary"}>{report.status}</Badge>
        {item.targetAuthorSuspended ? <Badge variant="destructive">Author suspended</Badge> : null}
        <span className="ml-auto text-xs text-muted-foreground">{dateText(report.createdAt)}</span>
      </div>

      <div className="flex flex-col gap-1">
        <p className="font-serif text-lg">
          <Link
            to="/recipes/$recipeId"
            params={{ recipeId: report.recipeId }}
            className="underline-offset-4 hover:underline"
          >
            {item.recipeTitle ?? "Recipe"}
          </Link>
        </p>
        {report.targetKind === "comment" && item.commentText !== null ? (
          <blockquote className="rounded-xl bg-sunken px-3 py-2 text-sm text-foreground">
            {item.commentText}
          </blockquote>
        ) : null}
        <p className="text-sm text-muted-foreground">
          Author:{" "}
          {item.targetAuthor === null ? (
            "Deleted member"
          ) : (
            <MemberLink memberId={item.targetAuthor.id}>{item.targetAuthor.displayName}</MemberLink>
          )}
          {" · "}
          Reported by:{" "}
          {item.reporter === null ? (
            "Deleted member"
          ) : (
            <MemberLink memberId={item.reporter.id}>{item.reporter.displayName}</MemberLink>
          )}
        </p>
        {report.details === null ? null : (
          <p className="text-sm text-foreground">Reporter note: {report.details}</p>
        )}
        {item.targetCurrentlyHidden ? (
          <p className="text-sm text-warning">
            Currently hidden: {item.targetHideReason ?? "Policy violation"}
          </p>
        ) : null}
      </div>

      {action === "hide" ? (
        <ReasonForm
          label="Reason for hiding"
          submitLabel="Hide content"
          danger
          busy={hide.isPending}
          error={hide.isError}
          onSubmit={(reason) => hide.mutate(reason)}
          onCancel={() => {
            hide.reset()
            setAction("none")
          }}
        />
      ) : action === "suspend" ? (
        <ReasonForm
          label={`Reason for suspending ${item.targetAuthor?.displayName ?? "member"}`}
          submitLabel="Suspend account"
          danger
          busy={suspend.isPending}
          error={suspend.isError}
          onSubmit={(reason) => suspend.mutate(reason)}
          onCancel={() => {
            suspend.reset()
            setAction("none")
          }}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          {report.status === "open" ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={dismiss.isPending}
                onClick={() => dismiss.mutate()}
              >
                Dismiss
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setAction("hide")}
              >
                Hide
              </Button>
            </>
          ) : null}
          {item.targetCurrentlyHidden ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={restore.isPending}
              onClick={() => restore.mutate()}
            >
              Restore
            </Button>
          ) : null}
          {canSuspend ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-destructive"
              onClick={() => setAction("suspend")}
            >
              Suspend account
            </Button>
          ) : null}
        </div>
      )}

      {dismiss.isError || restore.isError ? (
        <p role="alert" className="text-sm text-destructive">
          That didn't go through. Please try again.
        </p>
      ) : null}
    </li>
  )
}

const ModerationQueue = () => {
  const { data: me } = useSuspenseQuery(meQuery)
  const [filter, setFilter] = useState<"open" | "all">("open")
  const { data, error, isPending } = useQuery({
    ...moderationQueueQuery(filter),
    retry: false,
  })

  if (error !== null && isNoAccess(error)) {
    return (
      <>
        <PageTitle>Moderation</PageTitle>
        <p className="text-muted-foreground">You don't have access to the Moderator queue.</p>
      </>
    )
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle>Moderation queue</PageTitle>
        <fieldset className="flex gap-2" aria-label="Filter reports">
          <Button
            type="button"
            variant={filter === "open" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilter("open")}
          >
            Open
          </Button>
          <Button
            type="button"
            variant={filter === "all" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilter("all")}
          >
            All
          </Button>
        </fieldset>
      </div>

      {isPending ? <p className="text-muted-foreground">Loading reports...</p> : null}
      {error !== null ? (
        <p role="alert" className="text-sm text-destructive">
          We couldn't load the queue. Please try again.
        </p>
      ) : null}
      {data?.length === 0 ? (
        <p className="text-muted-foreground">
          {filter === "open" ? "No open reports." : "No reports yet."}
        </p>
      ) : null}
      {data !== undefined && data.length > 0 ? (
        <ul aria-label="Reports" className="flex flex-col gap-4">
          {data.map((item) => (
            <QueueCard key={item.report.id} item={item} currentMemberId={me.id} />
          ))}
        </ul>
      ) : null}
    </>
  )
}

export const Route = createFileRoute("/_app/moderation")({
  head: () => ({ meta: [{ title: "Moderation - Recipe Dock" }] }),
  component: ModerationQueue,
})
