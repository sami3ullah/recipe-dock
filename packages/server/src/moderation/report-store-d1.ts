import { and, desc, eq, ne, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import { Report, ReportStore } from "@recipe-dock/domain"

import { Db } from "../db/db.ts"
import { report as table } from "../db/schema.ts"

const decodeReport = Schema.decodeUnknownSync(Report)

export const ReportStoreD1 = Layer.effect(
  ReportStore,
  Effect.gen(function* () {
    const db = yield* Db

    return ReportStore.of({
      insert: (row) =>
        db
          .insert(table)
          .values({
            id: row.id,
            reporterId: row.reporterId,
            targetKind: row.targetKind,
            targetId: row.targetId,
            recipeId: row.recipeId,
            reason: row.reason,
            details: row.details,
            status: row.status,
            createdAt: row.createdAt,
            resolvedAt: row.resolvedAt,
            resolvedBy: row.resolvedBy,
            resolutionReason: row.resolutionReason,
          })
          .onConflictDoNothing()
          .returning({ id: table.id })
          .pipe(
            Effect.orDie,
            Effect.map((rows) =>
              rows.length === 0 ? ("duplicate" as const) : ("inserted" as const),
            ),
          ),

      find: (id) =>
        db
          .select()
          .from(table)
          .where(eq(table.id, id))
          .pipe(
            Effect.orDie,
            Effect.map(([row]) =>
              row === undefined ? Option.none() : Option.some(decodeReport(row)),
            ),
          ),

      list: (status) =>
        db
          .select()
          .from(table)
          .where(status === "open" ? eq(table.status, "open") : undefined)
          .orderBy(
            sql`case when ${table.status} = 'open' then 0 else 1 end`,
            desc(table.createdAt),
            desc(table.id),
          )
          .limit(200)
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.map((row) => decodeReport(row))),
          ),

      findByTarget: (targetKind, targetId) =>
        db
          .select()
          .from(table)
          .where(and(eq(table.targetKind, targetKind), eq(table.targetId, targetId)))
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.map((row) => decodeReport(row))),
          ),

      update: (row) =>
        db
          .update(table)
          .set({
            status: row.status,
            resolvedAt: row.resolvedAt,
            resolvedBy: row.resolvedBy,
            resolutionReason: row.resolutionReason,
          })
          .where(eq(table.id, row.id))
          .pipe(Effect.orDie, Effect.asVoid),

      deleteClosedByReporter: (reporterId) =>
        db
          .delete(table)
          .where(and(eq(table.reporterId, reporterId), ne(table.status, "open")))
          .pipe(Effect.orDie, Effect.asVoid),
    })
  }),
)
