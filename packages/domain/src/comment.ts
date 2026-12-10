import * as Schema from "effect/Schema"

import { commentLimits } from "./comment-limits.ts"
import { MemberId, MemberProfile } from "./member.ts"
import { RecipeId } from "./recipe.ts"

export const CommentId = Schema.String.pipe(Schema.brand("CommentId"))
export type CommentId = typeof CommentId.Type

/**
 * What a Member writes: trimmed, 1 to 1000 characters, in the Markdown
 * subset `readCommentText` understands. Stored as written; anything outside
 * the subset shows as plain text.
 */
export const CommentText = Schema.Trim.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(commentLimits.text),
)

/** A new Comment, or a reply to a top-level Comment when `parentId` is set. */
export const NewComment = Schema.Struct({
  text: CommentText,
  parentId: Schema.NullOr(CommentId),
})

export const CommentEdit = Schema.Struct({ text: CommentText })

const Millis = Schema.Int

/** A Comment as stored. Deletes are soft, so a deleted Comment keeps its place. */
export const Comment = Schema.Struct({
  id: CommentId,
  recipeId: RecipeId,
  /** Null when the author's account was erased and this Comment stayed as a placeholder for replies. */
  authorId: Schema.NullOr(MemberId),
  /** The top-level Comment this replies to. Replies are one level deep. */
  parentId: Schema.NullOr(CommentId),
  text: Schema.String,
  createdAt: Millis,
  editedAt: Schema.NullOr(Millis),
  deletedAt: Schema.NullOr(Millis),
  /** Set while a Moderator has hidden this Comment. */
  moderatorHiddenAt: Schema.NullOr(Millis),
  moderatorHideReason: Schema.NullOr(Schema.String),
})
export type Comment = typeof Comment.Type

const commentViewFields = {
  id: CommentId,
  /** Null for the "Comment deleted" placeholder. */
  author: Schema.NullOr(MemberProfile),
  /** Null for the "Comment deleted" placeholder. */
  text: Schema.NullOr(Schema.String),
  edited: Schema.Boolean,
  deleted: Schema.Boolean,
  /** Set only for the Comment's author when hidden by a Moderator. */
  hiddenReason: Schema.NullOr(Schema.String),
  createdAt: Millis,
  /** The viewer wrote it. */
  canEdit: Schema.Boolean,
  /** The viewer wrote it or owns the Recipe. */
  canDelete: Schema.Boolean,
  /** True when the viewer may report this Comment (Public Recipe, not own, live). */
  canReport: Schema.Boolean,
}

export const CommentReplyView = Schema.Struct(commentViewFields)
export type CommentReplyView = typeof CommentReplyView.Type

/** A top-level Comment as a reader sees it, with its replies oldest first. */
export const CommentView = Schema.Struct({
  ...commentViewFields,
  replies: Schema.Array(CommentReplyView),
})
export type CommentView = typeof CommentView.Type

/** A Recipe's whole thread, oldest first. */
export const CommentThread = Schema.Array(CommentView)
