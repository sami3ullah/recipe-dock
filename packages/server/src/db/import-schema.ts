import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core"

import { user } from "./auth-schema.ts"

/**
 * The photos or text an Import started from, kept with the Drafts it produced
 * as an owner-only heritage record.
 */
export const original = sqliteTable(
  "original",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    text: text("text"),
    photoIds: text("photo_ids", { mode: "json" }).notNull().default([]),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("original_owner_idx").on(table.ownerId)],
)

/**
 * One background Import job. Status transitions:
 * queued -> running -> (done | failed | not_a_recipe | waiting_for_budget)
 * queued -> cancelled (only while queued)
 * waiting_for_budget -> running (after 00:00 UTC)
 */
export const recipeImport = sqliteTable(
  "recipe_import",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    originalId: text("original_id").notNull(),
    status: text("status").notNull(),
    retryCount: integer("retry_count").notNull().default(0),
    retryAfter: integer("retry_after"),
    recipeIds: text("recipe_ids", { mode: "json" }).notNull().default([]),
    suggestedTags: text("suggested_tags", { mode: "json" }).notNull().default([]),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    index("import_owner_created_idx").on(table.ownerId, table.createdAt),
    index("import_status_retry_idx").on(table.status, table.retryAfter),
    index("import_original_idx").on(table.originalId),
  ],
)
