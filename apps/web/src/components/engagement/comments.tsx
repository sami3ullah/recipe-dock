import { commentLimits } from "@recipe-dock/domain/comment-limits"
import { Button } from "@recipe-dock/ui/components/button"
import { Textarea } from "@recipe-dock/ui/components/textarea"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { type FormEvent, useId, useState } from "react"

import {
  ApiError,
  api,
  type CommentView,
  commentsQuery,
  engagementQuery,
  isNotFound,
} from "../../lib/api.ts"
import { OFFLINE_WRITE_MESSAGE, useOnline } from "../../lib/online.ts"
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
  onSubmit,
  onCancel,
}: {
  readonly label: string
  readonly submitLabel: string
  readonly initial?: string
  readonly onSubmit: (text: string) => Promise<unknown>
  readonly onCancel?: () => void
}) => {
  const id = useId()
  const online = useOnline()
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
    <form onSubmit={submit} className="flex flex-col gap-2">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Textarea
        id={id}
        value={text}
        placeholder={label}
        aria-invalid={tooLong}
        readOnly={!online}
        className={!online ? "opacity-50" : undefined}
        onClick={() => {
          if (!online) showToast(OFFLINE_WRITE_MESSAGE)
        }}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span
          className={tooLong ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
          aria-live="polite"
        >
          {text.length}/{commentLimits.text}
        </span>
        {onCancel === undefined ? null : (
          <Button type="button" variant="ghost" className="h-9 px-3" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button
          type="submit"
          className={!online ? "h-9 px-4 opacity-50" : "h-9 px-4"}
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
    </form>
  )
}

/** One Comment or reply: author, date, "edited", text, and what the viewer may do to it. */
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
      <div id={`comment-${comment.id}`} className="flex scroll-mt-20 flex-col gap-1">
        <p className="text-sm text-muted-foreground italic">Comment deleted</p>
        {comment.hiddenReason === null ? null : (
          <p className="text-sm text-warning">Hidden by a Moderator: {comment.hiddenReason}</p>
        )}
      </div>
    )
  }
  const { author, text } = comment

  return (
    <article id={`comment-${comment.id}`} className="flex scroll-mt-20 flex-col gap-1.5">
      <p className="text-sm text-muted-foreground">
        <MemberLink memberId={author.id}>{author.displayName}</MemberLink>
        {" · "}
        {dateText(comment.createdAt)}
        {comment.edited ? " · edited" : null}
      </p>
      {mode === "edit" ? (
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
      ) : (
        <CommentBody text={text} />
      )}
      {mode === "confirmDelete" ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">Delete this comment?</span>
          <Button
            variant="destructive"
            size="sm"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            Delete comment
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setMode("read")}>
            Keep it
          </Button>
        </div>
      ) : mode === "read" ? (
        <div className="flex gap-1">
          {onReply === undefined ? null : (
            <Button
              variant="ghost"
              size="sm"
              aria-disabled={!online || undefined}
              className={online ? "" : "opacity-50"}
              onClick={() => {
                if (!online) {
                  showToast(OFFLINE_WRITE_MESSAGE)
                  return
                }
                onReply()
              }}
            >
              Reply
            </Button>
          )}
          {comment.canEdit ? (
            <Button
              variant="ghost"
              size="sm"
              aria-disabled={!online || undefined}
              className={online ? "" : "opacity-50"}
              onClick={() => {
                if (!online) {
                  showToast(OFFLINE_WRITE_MESSAGE)
                  return
                }
                setMode("edit")
              }}
            >
              Edit
            </Button>
          ) : null}
          {comment.canDelete ? (
            <Button
              variant="ghost"
              size="sm"
              aria-disabled={!online || undefined}
              className={online ? "" : "opacity-50"}
              onClick={() => {
                if (!online) {
                  showToast(OFFLINE_WRITE_MESSAGE)
                  return
                }
                setMode("confirmDelete")
              }}
            >
              Delete
            </Button>
          ) : null}
          {comment.canReport ? (
            <Button
              variant="ghost"
              size="sm"
              aria-disabled={!online || undefined}
              className={online ? "" : "opacity-50"}
              onClick={() => {
                if (!online) {
                  showToast(OFFLINE_WRITE_MESSAGE)
                  return
                }
                onReport(comment.id)
              }}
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
    <li className="flex flex-col gap-3">
      <CommentItem
        recipeId={recipeId}
        comment={comment}
        onReport={onReport}
        {...(comment.deleted ? {} : { onReply: () => setReplying(true) })}
      />
      {comment.replies.length === 0 && !replying ? null : (
        <div className="flex flex-col gap-3 border-l-2 pl-4">
          {comment.replies.length === 0 ? null : (
            <ul aria-label="Replies" className="flex flex-col gap-3">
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
  return (
    <section aria-labelledby="comments-heading" className="flex flex-col gap-4">
      <h2 id="comments-heading" className="font-serif text-2xl">
        Comments
      </h2>
      {isError && data === undefined ? (
        <p className="text-muted-foreground">The comments didn&apos;t load. Please try again.</p>
      ) : null}
      {data === undefined || data.length === 0 ? null : (
        <ul aria-label="Comments" className="flex flex-col gap-5">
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
        <p className="text-muted-foreground">No comments yet. Say what you thought.</p>
      ) : null}
      <CommentForm
        label="Add a comment"
        submitLabel="Post"
        onSubmit={async (text) => {
          await api.engagement.comment({ params: { recipeId }, payload: { text, parentId: null } })
          await refresh()
        }}
      />
      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} />
    </section>
  )
}
