import { commentLimits } from "@recipe-dock/domain/comment-limits"
import { Button } from "@recipe-dock/ui/components/button"
import { UserIcon } from "@recipe-dock/ui/components/icons"
import { Textarea } from "@recipe-dock/ui/components/textarea"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { type FormEvent, useId, useState } from "react"

import {
  ApiError,
  api,
  type CommentView,
  commentsQuery,
  engagementQuery,
  isNotFound,
  meQuery,
} from "../../lib/api.ts"
import { OFFLINE_WRITE_MESSAGE, useOnline } from "../../lib/online.ts"
import { MemberAvatar } from "../member-avatar.tsx"
import { MemberLink } from "../member-link.tsx"
import { ReportSheet, type ReportTarget } from "../report-sheet.tsx"
import { showToast } from "../undo-toast.tsx"
import { CommentBody } from "./comment-body.tsx"

type Reply = CommentView["replies"][number]

/** What to tell the Member when a Comment can't be posted or changed. */
const refusalText = (error: unknown) => {
  if (isNotFound(error)) return "This Recipe isn't available"
  if (error instanceof ApiError && error.status === 429) {
    return "You've posted a lot of comments. Please wait a little and try again."
  }
  return "That didn't go through. Please try again."
}

const dateText = (millis: number) =>
  new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(
    millis,
  )

/** Keeps the thread and the Comment count fresh after any change. */
const useRefreshThread = (recipeId: string) => {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: commentsQuery(recipeId).queryKey }),
      queryClient.invalidateQueries({ queryKey: engagementQuery(recipeId).queryKey }),
    ])
}

/** A text box for a Comment, a reply or an edit, with the 1000-character count. */
const CommentForm = ({
  label,
  submitLabel,
  initial = "",
  showAvatar = false,
  onSubmit,
  onCancel,
}: {
  readonly label: string
  readonly submitLabel: string
  readonly initial?: string
  readonly showAvatar?: boolean
  readonly onSubmit: (text: string) => Promise<unknown>
  readonly onCancel?: () => void
}) => {
  const id = useId()
  const online = useOnline()
  const { data: me } = useQuery(meQuery)
  const [text, setText] = useState(initial)
  const send = useMutation({
    mutationFn: () => onSubmit(text.trim()),
    onSuccess: () => setText(""),
  })
  const tooLong = text.length > commentLimits.text
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!online) {
      showToast(OFFLINE_WRITE_MESSAGE)
      return
    }
    if (text.trim() === "" || tooLong || send.isPending) return
    send.mutate()
  }
  return (
    <form onSubmit={submit} className="flex items-start gap-3.5">
      {showAvatar && me !== undefined ? (
        <MemberAvatar member={me} size="default" className="mt-1 shrink-0" />
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        <Textarea
          id={id}
          value={text}
          placeholder={label}
          aria-invalid={tooLong}
          readOnly={!online}
          className={cn(
            "min-h-[96px] rounded-2xl border-border bg-card/80 px-4 py-3.5 text-sm leading-relaxed",
            !online && "opacity-50",
          )}
          onClick={() => {
            if (!online) showToast(OFFLINE_WRITE_MESSAGE)
          }}
          onChange={(event) => setText(event.target.value)}
        />
        <div className="flex flex-wrap items-center justify-end gap-3">
          <span
            className={cn(
              "text-xs tabular-nums",
              tooLong ? "text-destructive" : "text-muted-foreground",
            )}
            aria-live="polite"
          >
            {text.length}/{commentLimits.text}
          </span>
          {onCancel === undefined ? null : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9 rounded-full px-3"
              onClick={onCancel}
            >
              Cancel
            </Button>
          )}
          <Button
            type="submit"
            className={cn("h-9 rounded-full px-5", !online && "opacity-50")}
            aria-disabled={!online || undefined}
            disabled={online && (text.trim() === "" || tooLong || send.isPending)}
          >
            {submitLabel}
          </Button>
        </div>
        {send.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {refusalText(send.error)}
          </p>
        ) : null}
      </div>
    </form>
  )
}

const actionBtnClass = (online: boolean) =>
  cn(
    "h-7 rounded-full px-2 text-xs font-medium text-muted-foreground hover:text-foreground",
    !online && "opacity-50",
  )

/** One Comment or reply: avatar/initials, author, date, "edited", text, and quiet inline actions. */
const CommentItem = ({
  recipeId,
  comment,
  onReply,
  onReport,
}: {
  readonly recipeId: string
  readonly comment: Reply
  readonly onReply?: () => void
  readonly onReport: (commentId: string) => void
}) => {
  const refresh = useRefreshThread(recipeId)
  const online = useOnline()
  const [mode, setMode] = useState<"read" | "edit" | "confirmDelete">("read")
  const remove = useMutation({
    mutationFn: () => api.engagement.deleteComment({ params: { commentId: comment.id } }),
    onSuccess: refresh,
  })

  if (comment.deleted || comment.author === null || comment.text === null) {
    return (
      <div id={`comment-${comment.id}`} className="flex scroll-mt-20 items-start gap-3.5">
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-sunken text-muted-foreground"
        >
          <UserIcon className="size-4" />
        </span>
        <div className="flex flex-col gap-1.5 pt-1">
          <p className="text-sm text-muted-foreground italic">Comment deleted</p>
          {comment.hiddenReason === null ? null : (
            <p className="text-sm text-warning">Hidden by a Moderator: {comment.hiddenReason}</p>
          )}
        </div>
      </div>
    )
  }
  const { author, text } = comment

  return (
    <article id={`comment-${comment.id}`} className="flex scroll-mt-20 items-start gap-3.5">
      <MemberAvatar member={author} size="default" className="mt-0.5 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <MemberLink memberId={author.id} className="text-sm font-semibold text-foreground">
            {author.displayName}
          </MemberLink>
          <span className="text-xs text-muted-foreground">
            {dateText(comment.createdAt)}
            {comment.edited ? " · edited" : null}
          </span>
        </div>
        {mode === "edit" ? (
          <div className="pt-1.5">
            <CommentForm
              label="Edit your comment"
              submitLabel="Save"
              initial={text}
              onCancel={() => setMode("read")}
              onSubmit={async (next) => {
                await api.engagement.editComment({
                  params: { commentId: comment.id },
                  payload: { text: next },
                })
                setMode("read")
                await refresh()
              }}
            />
          </div>
        ) : (
          <div className="pt-0.5 text-[15px] leading-relaxed text-foreground/90">
            <CommentBody text={text} />
          </div>
        )}
        {mode === "confirmDelete" ? (
          <div className="flex flex-wrap items-center gap-2.5 pt-1.5">
            <span className="text-xs text-muted-foreground">Delete this comment?</span>
            <Button
              variant="destructive"
              size="sm"
              className="h-7 rounded-full px-3 text-xs"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              Delete comment
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 rounded-full px-2.5 text-xs"
              onClick={() => setMode("read")}
            >
              Keep it
            </Button>
          </div>
        ) : mode === "read" ? (
          <div className="-ml-2 flex flex-wrap items-center gap-1 pt-1">
            {onReply === undefined ? null : (
              <Button
                variant="ghost"
                size="sm"
                aria-disabled={!online || undefined}
                className={actionBtnClass(online)}
                onClick={() => (online ? onReply() : showToast(OFFLINE_WRITE_MESSAGE))}
              >
                Reply
              </Button>
            )}
            {comment.canEdit ? (
              <Button
                variant="ghost"
                size="sm"
                aria-disabled={!online || undefined}
                className={actionBtnClass(online)}
                onClick={() => (online ? setMode("edit") : showToast(OFFLINE_WRITE_MESSAGE))}
              >
                Edit
              </Button>
            ) : null}
            {comment.canDelete ? (
              <Button
                variant="ghost"
                size="sm"
                aria-disabled={!online || undefined}
                className={actionBtnClass(online)}
                onClick={() =>
                  online ? setMode("confirmDelete") : showToast(OFFLINE_WRITE_MESSAGE)
                }
              >
                Delete
              </Button>
            ) : null}
            {comment.canReport ? (
              <Button
                variant="ghost"
                size="sm"
                aria-disabled={!online || undefined}
                className={actionBtnClass(online)}
                onClick={() => (online ? onReport(comment.id) : showToast(OFFLINE_WRITE_MESSAGE))}
              >
                Report
              </Button>
            ) : null}
          </div>
        ) : null}
        {remove.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {refusalText(remove.error)}
          </p>
        ) : null}
      </div>
    </article>
  )
}

const TopLevelComment = ({
  recipeId,
  comment,
  onReport,
}: {
  readonly recipeId: string
  readonly comment: CommentView
  readonly onReport: (commentId: string) => void
}) => {
  const refresh = useRefreshThread(recipeId)
  const [replying, setReplying] = useState(false)
  return (
    <li className="flex flex-col gap-4">
      <CommentItem
        recipeId={recipeId}
        comment={comment}
        onReport={onReport}
        {...(comment.deleted ? {} : { onReply: () => setReplying(true) })}
      />
      {comment.replies.length === 0 && !replying ? null : (
        <div className="ml-4 flex flex-col gap-4 border-l border-border/80 pl-6">
          {comment.replies.length === 0 ? null : (
            <ul aria-label="Replies" className="flex flex-col gap-5">
              {comment.replies.map((reply) => (
                <li key={reply.id}>
                  <CommentItem recipeId={recipeId} comment={reply} onReport={onReport} />
                </li>
              ))}
            </ul>
          )}
          {replying ? (
            <CommentForm
              label="Write a reply"
              submitLabel="Post reply"
              showAvatar
              onCancel={() => setReplying(false)}
              onSubmit={async (text) => {
                await api.engagement.comment({
                  params: { recipeId },
                  payload: { text, parentId: comment.id },
                })
                setReplying(false)
                await refresh()
              }}
            />
          ) : null}
        </div>
      )}
    </li>
  )
}

/**
 * The Recipe's one Comment thread: oldest first, replies one level deep.
 * Shown only on a Published Recipe the Member can see.
 */
export const Comments = ({ recipeId }: { readonly recipeId: string }) => {
  const refresh = useRefreshThread(recipeId)
  const { data, isError } = useQuery(commentsQuery(recipeId))
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null)
  const reportComment = (commentId: string) => setReportTarget({ kind: "comment", id: commentId })
  const totalCount =
    data === undefined ? 0 : data.reduce((sum, item) => sum + 1 + item.replies.length, 0)

  return (
    <section
      aria-labelledby="comments-heading"
      className="mt-2 flex flex-col gap-7 border-t border-border/80 pt-8 pb-4"
    >
      <div className="flex items-baseline gap-2.5">
        <h2 id="comments-heading" className="font-serif text-2xl">
          Comments
        </h2>
        {totalCount > 0 ? (
          <span className="text-sm text-muted-foreground tabular-nums">{totalCount}</span>
        ) : null}
      </div>
      {isError && data === undefined ? (
        <p className="text-muted-foreground">The comments didn&apos;t load. Please try again.</p>
      ) : null}
      {data === undefined || data.length === 0 ? null : (
        <ul aria-label="Comments" className="flex flex-col gap-7">
          {data.map((comment) => (
            <TopLevelComment
              key={comment.id}
              recipeId={recipeId}
              comment={comment}
              onReport={reportComment}
            />
          ))}
        </ul>
      )}
      {data?.length === 0 ? (
        <p className="text-sm text-muted-foreground">No comments yet. Say what you thought.</p>
      ) : null}
      <div className="pt-2">
        <CommentForm
          label="Add a comment"
          submitLabel="Post"
          showAvatar
          onSubmit={async (text) => {
            await api.engagement.comment({
              params: { recipeId },
              payload: { text, parentId: null },
            })
            await refresh()
          }}
        />
      </div>
      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} />
    </section>
  )
}
