import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"

import { user } from "./auth-schema.ts"
import { recipe } from "./recipe-schema.ts"

/**
 * In-app Notifications for Members.
 *
 * `event_key` is unique per recipient so one event never creates two
 * Notifications for one Member; for Likes it is keyed by the Recipe so Likes
 * collapse onto one row (`actor_ids` JSON array, most recent liker first).
 *
 * `recipe_id` cascades on Recipe erasure. `group_id` has no FK cascade so
 * `group_deleted` and `group_removed` Notifications outlive the Group row.
 */
export const notification = sqliteTable(
  "notification",
  {
    id: text("id").primaryKey(),
    recipientId: text("recipient_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    eventKey: text("event_key").notNull(),
    actorIds: text("actor_ids").notNull(),
    recipeId: text("recipe_id").references(() => recipe.id, { onDelete: "cascade" }),
    commentId: text("comment_id"),
    groupId: text("group_id"),
    exportId: text("export_id"),
    targetTitle: text("target_title"),
    groupName: text("group_name"),
    readAt: integer("read_at"),
    createdAt: integer("created_at").notNull(),
    bumpedAt: integer("bumped_at").notNull(),
  },
  (table) => [
    uniqueIndex("notification_recipient_event_idx").on(table.recipientId, table.eventKey),
    index("notification_recipient_bumped_idx").on(table.recipientId, table.bumpedAt, table.id),
    index("notification_recipient_unread_idx").on(table.recipientId, table.readAt),
    index("notification_recipe_idx").on(table.recipeId),
    index("notification_comment_idx").on(table.commentId),
    index("notification_group_idx").on(table.groupId),
    index("notification_bumped_idx").on(table.bumpedAt),
  ],
)
