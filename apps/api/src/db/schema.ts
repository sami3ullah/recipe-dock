import { sql } from "drizzle-orm";
import { int, sqliteTable, text, check, index } from "drizzle-orm/sqlite-core";
import { randomUUID } from "node:crypto";

export const usersTable = sqliteTable(
  "users",
  {
    id: text("id", { length: 36 })
      .primaryKey()
      .$default(() => randomUUID()),
    email: text().unique().notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    dateOfBirth: text("date_of_birth").notNull(),
    passwordHash: text("password_hash").notNull(),
    createdAt: int("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: int("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`)
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check("users_dob_valid", sql`date(${t.dateOfBirth}) IS ${t.dateOfBirth}`),
  ],
);

export const sessionsTable = sqliteTable(
  "sessions",
  {
    id: text().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    expiresAt: int("expires_at", { mode: "timestamp" }).notNull(),
    createdAt: int("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);
