import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"

import { user } from "./auth-schema.ts"
import { recipe } from "./recipe-schema.ts"

/**
 * Reports filed by Members against Public Recipes or Comments on them.
 * `reporter_id` is nullable (`onDelete: "set null"`) so open Reports survive
 * Account Deletion (#50) as "deleted Member".
 */
export const report = sqliteTable(
  "report",
  {
    id: text("id").primaryKey(),
    reporterId: text("reporter_id").references(() => user.id, { onDelete: "set null" }),
    targetKind: text("target_kind").notNull(),
    targetId: text("target_id").notNull(),
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipe.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    details: text("details"),
    status: text("status").notNull(),
    createdAt: integer("created_at").notNull(),
    resolvedAt: integer("resolved_at"),
    resolvedBy: text("resolved_by").references(() => user.id, { onDelete: "set null" }),
    resolutionReason: text("resolution_reason"),
  },
  (table) => [
    uniqueIndex("report_reporter_target_uidx").on(
      table.reporterId,
      table.targetKind,
      table.targetId,
    ),
    index("report_status_created_idx").on(table.status, table.createdAt, table.id),
    index("report_target_idx").on(table.targetKind, table.targetId),
  ],
)
