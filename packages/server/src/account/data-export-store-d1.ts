import { and, desc, eq, lte } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import { DataExport, DataExportStore } from "@recipe-dock/domain"

import { Db } from "../db/db.ts"
import { dataExport as table } from "../db/schema.ts"

const decodeExport = Schema.decodeUnknownSync(DataExport)

export const DataExportStoreD1 = Layer.effect(
  DataExportStore,
  Effect.gen(function* () {
    const db = yield* Db

    return DataExportStore.of({
      insert: (record) =>
        db
          .insert(table)
          .values({
            id: record.id,
            ownerId: record.ownerId,
            status: record.status,
            r2Key: record.r2Key,
            sizeBytes: record.sizeBytes,
            requestedAt: record.requestedAt,
            completedAt: record.completedAt,
            expiresAt: record.expiresAt,
          })
          .pipe(Effect.orDie, Effect.asVoid),

      find: (id) =>
        db
          .select()
          .from(table)
          .where(eq(table.id, id))
          .pipe(
            Effect.orDie,
            Effect.map(([row]) =>
              row === undefined ? Option.none() : Option.some(decodeExport(row)),
            ),
          ),

      latestFor: (ownerId) =>
        db
          .select()
          .from(table)
          .where(eq(table.ownerId, ownerId))
          .orderBy(desc(table.requestedAt), desc(table.id))
          .limit(1)
          .pipe(
            Effect.orDie,
            Effect.map(([row]) =>
              row === undefined ? Option.none() : Option.some(decodeExport(row)),
            ),
          ),

      listFor: (ownerId) =>
        db
          .select()
          .from(table)
          .where(eq(table.ownerId, ownerId))
          .orderBy(desc(table.requestedAt), desc(table.id))
          .limit(20)
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.map((row) => decodeExport(row))),
          ),

      update: (record) =>
        db
          .update(table)
          .set({
            status: record.status,
            r2Key: record.r2Key,
            sizeBytes: record.sizeBytes,
            completedAt: record.completedAt,
            expiresAt: record.expiresAt,
          })
          .where(eq(table.id, record.id))
          .pipe(Effect.orDie, Effect.asVoid),

      listExpiredBefore: (nowMs, limit) =>
        db
          .select()
          .from(table)
          .where(and(eq(table.status, "ready"), lte(table.expiresAt, nowMs)))
          .limit(limit)
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.map((row) => decodeExport(row))),
          ),
    })
  }),
)
