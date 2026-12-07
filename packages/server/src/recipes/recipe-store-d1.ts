import { and, desc, eq, isNotNull, lt, or, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import type { MemberId, RecipeId } from "@recipe-dock/domain"
import { Recipe, RecipeStore, RecipeSummary, Tag, Visibility } from "@recipe-dock/domain"

import { Db } from "../db/db.ts"
import { recipe as table } from "../db/schema.ts"

type Row = typeof table.$inferSelect

const decodeRecipe = Schema.decodeUnknownSync(Recipe)
const decodeSummary = Schema.decodeUnknownSync(RecipeSummary)
const decodeTags = Schema.decodeUnknownSync(Schema.Array(Tag))
const decodeVisibility = Schema.decodeUnknownSync(Schema.NullOr(Visibility))

const yieldOf = (row: Pick<Row, "yieldCount" | "yieldNoun">) =>
  row.yieldCount === null || row.yieldNoun === null
    ? null
    : { count: row.yieldCount, noun: row.yieldNoun }

const fromRow = (row: Row): Recipe =>
  decodeRecipe({
    id: row.id,
    ownerId: row.ownerId,
    title: row.title,
    description: row.description,
    yield: yieldOf(row),
    totalTime: row.totalTimeMinutes,
    ingredientSections: row.ingredientSections,
    ingredients: row.ingredients,
    steps: row.steps,
    tips: row.tips,
    tags: row.tags,
    coverPhotoId: row.coverPhotoId,
    state: row.state,
    visibility: row.visibility,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    firstPublishedAt: row.firstPublishedAt,
    firstPublicAt: row.firstPublicAt,
    lastPublishedAt: row.lastPublishedAt,
  })

const toRow = (recipe: Recipe): Row => ({
  id: recipe.id,
  ownerId: recipe.ownerId,
  title: recipe.title,
  description: recipe.description,
  yieldCount: recipe.yield?.count ?? null,
  yieldNoun: recipe.yield?.noun ?? null,
  totalTimeMinutes: recipe.totalTime,
  ingredientSections: recipe.ingredientSections,
  ingredients: recipe.ingredients,
  steps: recipe.steps,
  tips: recipe.tips,
  tags: recipe.tags,
  coverPhotoId: recipe.coverPhotoId,
  state: recipe.state,
  visibility: recipe.visibility,
  version: recipe.version,
  createdAt: recipe.createdAt,
  updatedAt: recipe.updatedAt,
  firstPublishedAt: recipe.firstPublishedAt,
  firstPublicAt: recipe.firstPublicAt,
  lastPublishedAt: recipe.lastPublishedAt,
})

/** An opaque list position: the last row's `updatedAt` and `id`. */
const encodeCursor = (row: { readonly updatedAt: number; readonly id: string }) =>
  `${row.updatedAt}.${row.id}`

const decodeCursor = (cursor: string | null) => {
  const match = cursor === null ? null : /^(\d+)\.(.+)$/.exec(cursor)
  return match === null ? null : { updatedAt: Number(match[1]), id: String(match[2]) }
}

export const RecipeStoreD1 = Layer.effect(
  RecipeStore,
  Effect.gen(function* () {
    const db = yield* Db

    return RecipeStore.of({
      insert: (recipe) => db.insert(table).values(toRow(recipe)).pipe(Effect.orDie, Effect.asVoid),

      find: (id: RecipeId) =>
        db
          .select()
          .from(table)
          .where(eq(table.id, id))
          .pipe(
            Effect.orDie,
            Effect.map(([row]) => (row === undefined ? Option.none() : Option.some(fromRow(row)))),
          ),

      update: (recipe, baseVersion) =>
        db
          .update(table)
          .set(toRow(recipe))
          .where(and(eq(table.id, recipe.id), eq(table.version, baseVersion)))
          .returning({ id: table.id })
          .pipe(
            Effect.orDie,
            Effect.map((rows) => (rows.length === 0 ? ("stale" as const) : ("written" as const))),
          ),

      listOwnedBy: (ownerId: MemberId, { cursor, limit }) => {
        const after = decodeCursor(cursor)
        return db
          .select({
            id: table.id,
            ownerId: table.ownerId,
            title: table.title,
            description: table.description,
            yieldCount: table.yieldCount,
            yieldNoun: table.yieldNoun,
            totalTime: table.totalTimeMinutes,
            coverPhotoId: table.coverPhotoId,
            state: table.state,
            visibility: table.visibility,
            updatedAt: table.updatedAt,
          })
          .from(table)
          .where(
            and(
              eq(table.ownerId, ownerId),
              after === null
                ? undefined
                : or(
                    lt(table.updatedAt, after.updatedAt),
                    and(eq(table.updatedAt, after.updatedAt), lt(table.id, after.id)),
                  ),
            ),
          )
          .orderBy(desc(table.updatedAt), desc(table.id))
          .limit(limit + 1)
          .pipe(
            Effect.orDie,
            Effect.map((rows) => {
              const page = rows.slice(0, limit)
              const last = page.at(-1)
              return {
                recipes: page.map(({ yieldCount, yieldNoun, ...row }) =>
                  decodeSummary({ ...row, yield: yieldOf({ yieldCount, yieldNoun }) }),
                ),
                nextCursor: rows.length > limit && last !== undefined ? encodeCursor(last) : null,
              }
            }),
          )
      },

      tagsUsedBy: (ownerId) =>
        db
          .selectDistinct({ tag: sql<string>`tag.value` })
          .from(sql`${table}, json_each(${table.tags}) as tag`)
          .where(eq(table.ownerId, ownerId))
          .pipe(
            Effect.orDie,
            Effect.map((rows) => decodeTags(rows.map(({ tag }) => tag))),
          ),

      lastUsedVisibility: (ownerId) =>
        db
          .select({ visibility: table.visibility })
          .from(table)
          .where(and(eq(table.ownerId, ownerId), isNotNull(table.lastPublishedAt)))
          .orderBy(desc(table.lastPublishedAt))
          .limit(1)
          .pipe(
            Effect.orDie,
            Effect.map(([row]) => decodeVisibility(row?.visibility ?? null)),
          ),
    })
  }),
)
