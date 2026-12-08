/**
 * Comment use cases. One thread per Published Recipe, shared by everyone who
 * can see it (across all its Groups). Replies are one level deep and both
 * levels read oldest first. Deletes are soft: a deleted Comment with replies
 * stays as a "Comment deleted" placeholder, one without replies disappears.
 */
import { Effect, Option } from "effect"
import * as Schema from "effect/Schema"
import { Duration } from "effect"

import type { Comment, CommentReplyView, CommentView } from "./comment.ts"
import { CommentId } from "./comment.ts"
import { commentLimits } from "./comment-limits.ts"
import { engageableRecipe } from "./engagement.ts"
import type { MemberId, MemberProfile } from "./member.ts"
import { clearCommentNotifications, notifyComment } from "./notifications.ts"
import { EngagementStore, MemberStore, now } from "./ports.ts"
import type { Recipe, RecipeId } from "./recipe.ts"

/** No such Comment, or it was deleted. */
export class CommentNotAvailable extends Schema.TaggedError<CommentNotAvailable>()(
  "CommentNotAvailable",
  {},
) {}

/** Only the author edits a Comment; the author or the Recipe owner deletes it. */
export class CannotChangeComment extends Schema.TaggedError<CannotChangeComment>()(
  "CannotChangeComment",
  {},
) {}

/** Replies answer a top-level Comment, never another reply. */
export class RepliesAreOneLevel extends Schema.TaggedError<RepliesAreOneLevel>()(
  "RepliesAreOneLevel",
  {},
) {}

/** The Member posted `commentLimits.perHour` Comments in the last hour. */
export class CommentRateLimited extends Schema.TaggedError<CommentRateLimited>()(
  "CommentRateLimited",
  {},
) {}

const HOUR = Duration.toMillis(Duration.hours(1))

const isDeleted = (comment: Comment) => comment.deletedAt !== null
const isHidden = (comment: Comment) => comment.moderatorHiddenAt !== null
const isGone = (comment: Comment) => isDeleted(comment) || isHidden(comment)

/** Builds the thread `viewer` reads from every stored Comment, oldest first. */
const threadOf = Effect.fn(function* (
  viewer: MemberId,
  recipe: Recipe,
  all: ReadonlyArray<Comment>,
) {
  const members = yield* MemberStore
  const allAuthorIds = [...new Set(all.flatMap((c) => (c.authorId === null ? [] : [c.authorId])))]
  const hiddenAuthors = new Set(yield* members.hiddenMemberIds(allAuthorIds))
  const isAuthorHidden = (comment: Comment) =>
    comment.authorId !== null && comment.authorId !== viewer && hiddenAuthors.has(comment.authorId)
  const isInvisible = (comment: Comment) => isGone(comment) || isAuthorHidden(comment)

  const repliesTo = new Map<CommentId, Array<Comment>>()
  for (const comment of all) {
    if (comment.parentId === null) continue
    if (isDeleted(comment)) continue
    if ((isHidden(comment) || isAuthorHidden(comment)) && comment.authorId !== viewer) continue
    repliesTo.set(comment.parentId, [...(repliesTo.get(comment.parentId) ?? []), comment])
  }
  const shown = all.filter(
    (comment) =>
      comment.parentId === null &&
      (!isInvisible(comment) ||
        (repliesTo.get(comment.id)?.length ?? 0) > 0 ||
        (isHidden(comment) && comment.authorId === viewer)),
  )
  const authorIds = new Set<MemberId>(
    shown.flatMap((comment) => [
      ...(isInvisible(comment) || comment.authorId === null ? [] : [comment.authorId]),
      ...(repliesTo.get(comment.id) ?? []).flatMap((reply) =>
        isInvisible(reply) || reply.authorId === null ? [] : [reply.authorId],
      ),
    ]),
  )
  const profiles = new Map<MemberId, MemberProfile>()
  yield* Effect.forEach(
    authorIds,
    (id) =>
      members.profile(id).pipe(
        Effect.orDie,
        Effect.map((profile) => profiles.set(id, profile)),
      ),
    { concurrency: "unbounded", discard: true },
  )

  const canReportRecipe =
    recipe.state === "published" &&
    recipe.visibility === "public" &&
    recipe.moderatorHiddenAt === null

  const view = (comment: Comment): CommentReplyView =>
    isInvisible(comment)
      ? {
          id: comment.id,
          author: null,
          text: null,
          edited: false,
          deleted: true,
          hiddenReason:
            isHidden(comment) && comment.authorId === viewer ? comment.moderatorHideReason : null,
          createdAt: comment.createdAt,
          canEdit: false,
          canDelete: false,
          canReport: false,
        }
      : {
          id: comment.id,
          author: comment.authorId === null ? null : (profiles.get(comment.authorId) ?? null),
          text: comment.text,
          edited: comment.editedAt !== null,
          deleted: false,
          hiddenReason: null,
          createdAt: comment.createdAt,
          canEdit: comment.authorId === viewer,
          canDelete: comment.authorId === viewer || recipe.ownerId === viewer,
          canReport: canReportRecipe && comment.authorId !== viewer,
        }

  return shown.map((comment): CommentView =>
    Object.assign(view(comment), { replies: (repliesTo.get(comment.id) ?? []).map(view) }),
  )
})

/** The Recipe's thread as `viewer` reads it. */
export const recipeComments = Effect.fn("recipeComments")(function* (
  viewer: MemberId,
  id: RecipeId,
) {
  const recipe = yield* engageableRecipe(viewer, id)
  const store = yield* EngagementStore
  return yield* threadOf(viewer, recipe, yield* store.commentsOn(id))
})

const viewOne = Effect.fn(function* (viewer: MemberId, recipe: Recipe, comment: Comment) {
  const [view] = yield* threadOf(viewer, recipe, [{ ...comment, parentId: null }])
  return view === undefined ? yield* Effect.die("a live Comment always has a view") : view
})

/**
 * Posts a Comment, or a reply to a top-level Comment. Refused with
 * RecipeNotAvailable when the Recipe has gone out of the Member's sight,
 * even while they were writing.
 */
export const postComment = Effect.fn("postComment")(function* (
  author: MemberId,
  id: RecipeId,
  input: { readonly text: string; readonly parentId: CommentId | null },
) {
  const recipe = yield* engageableRecipe(author, id)
  const store = yield* EngagementStore
  let parentAuthorId: MemberId | null = null
  if (input.parentId !== null) {
    const parent = yield* store.findComment(input.parentId)
    if (Option.isNone(parent) || parent.value.recipeId !== id || isGone(parent.value)) {
      return yield* new CommentNotAvailable()
    }
    if (parent.value.parentId !== null) return yield* new RepliesAreOneLevel()
    parentAuthorId = parent.value.authorId
  }
  const time = yield* now
  if ((yield* store.commentsPostedSince(author, time - HOUR)) >= commentLimits.perHour) {
    return yield* new CommentRateLimited()
  }
  const comment: Comment = {
    id: CommentId.make(crypto.randomUUID()),
    recipeId: id,
    authorId: author,
    parentId: input.parentId,
    text: input.text,
    createdAt: time,
    editedAt: null,
    deletedAt: null,
    moderatorHiddenAt: null,
    moderatorHideReason: null,
  }
  yield* store.insertComment(comment)
  yield* notifyComment(comment, recipe, parentAuthorId)
  return yield* viewOne(author, recipe, comment)
})

/** A live Comment and its Recipe, if the Member can still see that Recipe. */
const liveComment = Effect.fn(function* (member: MemberId, commentId: CommentId) {
  const store = yield* EngagementStore
  const found = yield* store.findComment(commentId)
  if (Option.isNone(found) || isGone(found.value)) return yield* new CommentNotAvailable()
  const recipe = yield* engageableRecipe(member, found.value.recipeId)
  return { comment: found.value, recipe }
})

/** The author changes what they wrote; the Comment then shows "edited". */
export const editComment = Effect.fn("editComment")(function* (
  member: MemberId,
  commentId: CommentId,
  text: string,
) {
  const { comment, recipe } = yield* liveComment(member, commentId)
  if (comment.authorId !== member) return yield* new CannotChangeComment()
  const store = yield* EngagementStore
  const edited: Comment = { ...comment, text, editedAt: yield* now }
  yield* store.updateComment(edited)
  return yield* viewOne(member, recipe, edited)
})

/** The author, or the Recipe's owner, deletes a Comment. Soft: the row stays. */
export const deleteComment = Effect.fn("deleteComment")(function* (
  member: MemberId,
  commentId: CommentId,
) {
  const { comment, recipe } = yield* liveComment(member, commentId)
  if (comment.authorId !== member && recipe.ownerId !== member) {
    return yield* new CannotChangeComment()
  }
  const store = yield* EngagementStore
  yield* store.updateComment({ ...comment, deletedAt: yield* now })
  return yield* clearCommentNotifications(comment.id)
})
