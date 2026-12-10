import { and, desc, eq, inArray, lte, or, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import { ImportId, ImportStore, Original, RecipeImport } from "@recipe-dock/domain"

import { Db } from "../db/db.ts"
import {
  original as originalTable,
  recipe as recipeTable,
  recipeImport as importTable,
} from "../db/schema.ts"

const decodeOriginal = Schema.decodeUnknownSync(Original)
const decodeImport = Schema.decodeUnknownSync(RecipeImport)

const ACTIVE_STATUSES = ["queued", "running", "waiting_for_budget", "failed", "not_a_recipe"]

type OriginalRow = typeof originalTable.$inferSelect
type ImportRow = typeof importTable.$inferSelect

const fromOriginalRow = (row: OriginalRow): Original =>
  decodeOriginal({
    id: row.id,
    ownerId: row.ownerId,
    kind: row.kind,
    text: row.text,
    photoIds: row.photoIds,
    createdAt: row.createdAt,
  })

const fromImportRow = (row: ImportRow): RecipeImport =>
  decodeImport({
    id: row.id,
    ownerId: row.ownerId,
    originalId: row.originalId,
    status: row.status,
    retryCount: row.retryCount,
    retryAfter: row.retryAfter,
    recipeIds: row.recipeIds,
    suggestedTags: row.suggestedTags,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  })

export const ImportStoreD1 = Layer.effect(
  ImportStore,
  Effect.gen(function* () {
    const db = yield* Db

    return ImportStore.of({
      insertOriginal: (orig) =>
        db
          .insert(originalTable)
          .values({
            id: orig.id,
            ownerId: orig.ownerId,
            kind: orig.kind,
            text: orig.text,
            photoIds: [...orig.photoIds],
            createdAt: orig.createdAt,
          })
          .pipe(Effect.asVoid, Effect.orDie),

      findOriginal: (id) =>
        db
          .select()
          .from(originalTable)
          .where(eq(originalTable.id, id))
          .limit(1)
          .pipe(
            Effect.map(([row]) =>
              row === undefined ? Option.none() : Option.some(fromOriginalRow(row)),
            ),
            Effect.orDie,
          ),

      deleteOriginal: (id) =>
        db.delete(originalTable).where(eq(originalTable.id, id)).pipe(Effect.asVoid, Effect.orDie),

      clearOriginalFromRecipes: (originalId) =>
        db
          .update(recipeTable)
          .set({ originalId: null })
          .where(eq(recipeTable.originalId, originalId))
          .pipe(Effect.asVoid, Effect.orDie),

      insertImport: (imp) =>
        db
          .insert(importTable)
          .values({
            id: imp.id,
            ownerId: imp.ownerId,
            originalId: imp.originalId,
            status: imp.status,
            retryCount: imp.retryCount,
            retryAfter: imp.retryAfter,
            recipeIds: [...imp.recipeIds],
            suggestedTags: [...imp.suggestedTags],
            createdAt: imp.createdAt,
            updatedAt: imp.updatedAt,
          })
          .pipe(Effect.asVoid, Effect.orDie),

      findImport: (id) =>
        db
          .select()
          .from(importTable)
          .where(eq(importTable.id, id))
          .limit(1)
          .pipe(
            Effect.map(([row]) =>
              row === undefined ? Option.none() : Option.some(fromImportRow(row)),
            ),
            Effect.orDie,
          ),

      updateImport: (imp) =>
        db
          .update(importTable)
          .set({
            status: imp.status,
            retryCount: imp.retryCount,
            retryAfter: imp.retryAfter,
            recipeIds: [...imp.recipeIds],
            suggestedTags: [...imp.suggestedTags],
            updatedAt: imp.updatedAt,
          })
          .where(eq(importTable.id, imp.id))
          .pipe(Effect.asVoid, Effect.orDie),

      cancelIfQueued: (id, updatedAt) =>
        db
          .update(importTable)
          .set({ status: "cancelled", updatedAt })
          .where(and(eq(importTable.id, id), eq(importTable.status, "queued")))
          .returning({ id: importTable.id })
          .pipe(
            Effect.map((rows) => rows.length > 0),
            Effect.orDie,
          ),

      listActiveFor: (ownerId) =>
        db
          .select()
          .from(importTable)
          .where(
            and(
              eq(importTable.ownerId, ownerId),
              or(
                inArray(importTable.status, ACTIVE_STATUSES),
                and(
                  eq(importTable.status, "done"),
                  sql`json_array_length(${importTable.recipeIds}) > 1`,
                ),
              ),
            ),
          )
          .orderBy(desc(importTable.createdAt))
          .pipe(
            Effect.map((rows) => rows.map(fromImportRow)),
            Effect.orDie,
          ),

      listDueBudgetImports: (nowMs, limit) =>
        db
          .select({ id: importTable.id })
          .from(importTable)
          .where(
            and(eq(importTable.status, "waiting_for_budget"), lte(importTable.retryAfter, nowMs)),
          )
          .limit(limit)
          .pipe(
            Effect.map((rows) => rows.map((r) => ImportId.make(r.id))),
            Effect.orDie,
          ),

      findOrphanedOriginals: (limit) =>
        db
          .select()
          .from(originalTable)
          .where(
            and(
              sql`NOT EXISTS (SELECT 1 FROM recipe WHERE recipe.original_id = ${originalTable.id})`,
              sql`NOT EXISTS (SELECT 1 FROM recipe_import WHERE recipe_import.original_id = ${originalTable.id} AND recipe_import.status IN ('queued', 'running', 'waiting_for_budget', 'failed', 'not_a_recipe'))`,
            ),
          )
          .limit(limit)
          .pipe(
            Effect.map((rows) => rows.map(fromOriginalRow)),
            Effect.orDie,
          ),

      isOriginalReferenced: (originalId) =>
        db
          .select({
            referenced: sql<number>`(
              EXISTS (SELECT 1 FROM recipe WHERE recipe.original_id = ${originalId})
              OR EXISTS (SELECT 1 FROM recipe_import WHERE recipe_import.original_id = ${originalId} AND recipe_import.status IN ('queued', 'running', 'waiting_for_budget', 'failed', 'not_a_recipe'))
            )`,
          })
          .from(originalTable)
          .where(eq(originalTable.id, originalId))
          .limit(1)
          .pipe(
            Effect.map(([row]) => row !== undefined && row.referenced > 0),
            Effect.orDie,
          ),

      listOriginalsByOwner: (ownerId) =>
        db
          .select()
          .from(originalTable)
          .where(eq(originalTable.ownerId, ownerId))
          .orderBy(desc(originalTable.createdAt))
          .pipe(
            Effect.map((rows) => rows.map(fromOriginalRow)),
            Effect.orDie,
          ),
    })
  }),
)
