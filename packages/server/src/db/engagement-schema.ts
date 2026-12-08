import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core"

import { user } from "./auth-schema.ts"
import { recipe } from "./recipe-schema.ts"

/**
 * Engagement belongs to the Recipe: rows outlive Visibility changes and
 * unpublishing, and go only when the Recipe or the Member is erased.
 */
export const recipeLike = sqliteTable(
  "recipe_like",
  {
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipe.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    likedAt: integer("liked_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.recipeId, table.memberId] }),
    index("recipe_like_recipe_liked_idx").on(table.recipeId, table.likedAt),
  ],
)

export const recipeFavorite = sqliteTable(
  "recipe_favorite",
  {
    memberId: text("member_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipe.id, { onDelete: "cascade" }),
    favoritedAt: integer("favorited_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.memberId, table.recipeId] }),
    index("recipe_favorite_member_favorited_idx").on(
      table.memberId,
      table.favoritedAt,
      table.recipeId,
    ),
  ],
)

/**
 * One Comment thread per Recipe. `parent_id` is a top-level Comment for a
 * reply (one level deep). Deletes are soft (`deleted_at`) so a deleted
 * Comment with replies can stay as a placeholder.
 */
export const comment = sqliteTable(
  "comment",
  {
    id: text("id").primaryKey(),
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipe.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    parentId: text("parent_id"),
    text: text("text").notNull(),
    createdAt: integer("created_at").notNull(),
    editedAt: integer("edited_at"),
    deletedAt: integer("deleted_at"),
    /** Set while a Moderator has hidden this Comment. */
    moderatorHiddenAt: integer("moderator_hidden_at"),
    moderatorHideReason: text("moderator_hide_reason"),
  },
  (table) => [
    index("comment_recipe_created_idx").on(table.recipeId, table.createdAt, table.id),
    index("comment_author_created_idx").on(table.authorId, table.createdAt),
  ],
)
