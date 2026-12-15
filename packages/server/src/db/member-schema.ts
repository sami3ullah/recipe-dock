import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core"

import { user } from "./auth-schema.ts"

/**
 * What a Member chose for themselves, kept apart from Better Auth's `user`
 * row, which Google rewrites on every sign-in. A missing row, or a null
 * `display_name`, means the Member has not edited their name and their
 * Google name shows.
 *
 * Also holds Moderator role (set outside the app) and account suspension
 * state, kept strictly private and never exposed on `MemberProfile`.
 */
export const memberProfile = sqliteTable("member_profile", {
  memberId: text("member_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  displayName: text("display_name"),
  country: text("country"),
  /** 1 when the Member has the Moderator role (set outside the app). */
  isModerator: integer("is_moderator").notNull().default(0),
  /** Set while the Member's account is suspended. */
  suspendedAt: integer("suspended_at"),
  suspensionReason: text("suspension_reason"),
  /** Set while the Member's account is in the 30-day Account Deletion grace period. */
  deletionScheduledAt: integer("deletion_scheduled_at"),
  /** 1 once the Member has customized their Quick Filter bar (including clearing all chips). */
  quickFiltersCustomized: integer("quick_filters_customized").notNull().default(0),
})
