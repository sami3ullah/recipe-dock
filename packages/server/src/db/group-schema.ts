import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core"

import { user } from "./auth-schema.ts"
import { recipe } from "./recipe-schema.ts"

/** One row per Group. `group` is an SQL keyword, hence the plural. */
export const groups = sqliteTable(
  "groups",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    adminId: text("admin_id")
      .notNull()
      .references(() => user.id),
    inviteToken: text("invite_token").notNull().unique(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("groups_admin_idx").on(table.adminId)],
)

/** Who is in which Group, and since when (for the longest-standing fallback). */
export const groupMember = sqliteTable(
  "group_member",
  {
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    joinedAt: integer("joined_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.groupId, table.memberId] }),
    index("group_member_member_idx").on(table.memberId, table.joinedAt),
  ],
)

/**
 * Which Recipes are shared to which Groups, and since when: the index the
 * Group Page reads. Derived from `recipe.group_ids` in the same batch as
 * every Recipe write, so it always matches the row.
 */
export const groupRecipe = sqliteTable(
  "group_recipe",
  {
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipe.id, { onDelete: "cascade" }),
    sharedAt: integer("shared_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.groupId, table.recipeId] }),
    index("group_recipe_shared_idx").on(table.groupId, table.sharedAt, table.recipeId),
    index("group_recipe_recipe_idx").on(table.recipeId),
  ],
)
