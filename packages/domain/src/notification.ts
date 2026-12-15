/**
 * Notifications: in-app messages telling a Member something happened that
 * involves them. Never sent by email or push. Likes collapse into one
 * Notification per Recipe; Comments never collapse. Later tickets add
 * Moderator, Import, Data Export and legal-change kinds through the same model.
 */
import { Duration } from "effect"
import * as Schema from "effect/Schema"

import { CommentId } from "./comment.ts"
import { DataExportId } from "./data-export.ts"
import { GroupId } from "./group.ts"
import { MemberId, MemberProfile } from "./member.ts"
import { formatNotification, notificationKinds, unreadBadgeLabel } from "./notification-format.ts"
import { RecipeId } from "./recipe.ts"

export { formatNotification, notificationKinds, unreadBadgeLabel }

export const NotificationId = Schema.String.pipe(Schema.brand("NotificationId"))
export type NotificationId = typeof NotificationId.Type

export const NotificationKind = Schema.Literals(notificationKinds)
export type NotificationKind = typeof NotificationKind.Type

/**
 * A stored Notification. `eventKey` is unique per recipient so one event
 * never creates two Notifications for one Member; for Likes it is keyed by
 * the Recipe so Likes collapse onto one row.
 */
export const Notification = Schema.Struct({
  id: NotificationId,
  recipientId: MemberId,
  kind: NotificationKind,
  eventKey: Schema.String,
  actorIds: Schema.Array(MemberId),
  recipeId: Schema.NullOr(RecipeId),
  commentId: Schema.NullOr(CommentId),
  groupId: Schema.NullOr(GroupId),
  exportId: Schema.optionalKey(Schema.NullOr(DataExportId)),
  targetTitle: Schema.NullOr(Schema.String),
  groupName: Schema.NullOr(Schema.String),
  readAt: Schema.NullOr(Schema.Int),
  createdAt: Schema.Int,
  bumpedAt: Schema.Int,
})
export type Notification = typeof Notification.Type

/** A Notification as the Member reads it in the bell panel or a toast. */
export const NotificationView = Schema.Struct({
  id: NotificationId,
  kind: NotificationKind,
  leadActor: Schema.NullOr(MemberProfile),
  actorCount: Schema.Int,
  recipeId: Schema.NullOr(RecipeId),
  commentId: Schema.NullOr(CommentId),
  groupId: Schema.NullOr(GroupId),
  exportId: Schema.optionalKey(Schema.NullOr(DataExportId)),
  targetTitle: Schema.NullOr(Schema.String),
  groupName: Schema.NullOr(Schema.String),
  read: Schema.Boolean,
  bumpedAt: Schema.Int,
})
export type NotificationView = typeof NotificationView.Type

/** One page of a Member's Notifications, newest bumped first. */
export const NotificationPage = Schema.Struct({
  notifications: Schema.Array(NotificationView),
  unreadCount: Schema.Int,
  nextCursor: Schema.NullOr(Schema.String),
})
export type NotificationPage = typeof NotificationPage.Type

/** Notifications are erased after 90 days by the daily cleanup job. */
export const notificationRetentionDays = 90
const RETENTION_MS = Duration.toMillis(Duration.days(notificationRetentionDays))

/** Notifications bumped at or before this time are due for erasure. */
export const notificationsDueBefore = (nowMs: number) => nowMs - RETENTION_MS
