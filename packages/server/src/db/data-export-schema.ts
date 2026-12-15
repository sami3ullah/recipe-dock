import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core"

import { user } from "./auth-schema.ts"

/**
 * Data Export requests. Built in the background by the queue consumer into a
 * ZIP stored in R2 (`exports/<owner>/<id>.zip`). Download links expire after
 * 7 days, and the daily cleanup job deletes expired ZIPs.
 */
export const dataExport = sqliteTable(
  "data_export",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    status: text("status").notNull(),
    r2Key: text("r2_key"),
    sizeBytes: integer("size_bytes"),
    requestedAt: integer("requested_at").notNull(),
    completedAt: integer("completed_at"),
    expiresAt: integer("expires_at"),
  },
  (table) => [
    index("data_export_owner_requested_idx").on(table.ownerId, table.requestedAt),
    index("data_export_status_expires_idx").on(table.status, table.expiresAt),
  ],
)
