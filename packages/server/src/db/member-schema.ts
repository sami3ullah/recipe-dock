import { sqliteTable, text } from "drizzle-orm/sqlite-core"

import { user } from "./auth-schema.ts"

/**
 * What a Member chose for themselves, kept apart from Better Auth's `user`
 * row, which Google rewrites on every sign-in. A missing row, or a null
 * `display_name`, means the Member has not edited their name and their
 * Google name shows.
 */
export const memberProfile = sqliteTable("member_profile", {
  memberId: text("member_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  displayName: text("display_name"),
  country: text("country"),
})
