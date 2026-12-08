import type { SQL } from "drizzle-orm"
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import type { MemberId } from "@recipe-dock/domain"
import {
  Recipe,
  RecipeId,
  RecipeState,
  RecipeStore,
  RecipeSummary,
  Visibility,
} from "@recipe-dock/domain"

import { Db } from "../db/db.ts"
import { recipe as table } from "../db/schema.ts"

type Row = typeof table.$inferSelect

const decodeRecipe = Schema.decodeUnknownSync(Recipe)
const decodeSummary = Schema.decodeUnknownSync(RecipeSummary)
const decodeVisibility = Schema.decodeUnknownSync(Schema.NullOr(Visibility))
const decodeDeleted = Schema.decodeUnknownSync(
  Schema.Struct({ id: RecipeId, title: Schema.String, state: RecipeState, deletedAt: Schema.Int }),
)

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
    state: row.state,
    visibility: row.visibility,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    firstPublishedAt: row.firstPublishedAt,
    firstPublicAt: row.firstPublicAt,
    lastPublishedAt: row.lastPublishedAt,
    deletedAt: row.deletedAt,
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
  state: recipe.state,
  visibility: recipe.visibility,
  version: recipe.version,
  createdAt: recipe.createdAt,
  updatedAt: recipe.updatedAt,
  firstPublishedAt: recipe.firstPublishedAt,
  firstPublicAt: recipe.firstPublicAt,
  lastPublishedAt: recipe.lastPublishedAt,
  deletedAt: recipe.deletedAt,
})

/** D1 allows 100 bound parameters per query. */
const MAX_BOUND_IDS = 90

const chunks = <A>(items: ReadonlyArray<A>, size: number): Array<Array<A>> =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  )

/** Makes `%`, `_` and `\` in typed text match themselves in `LIKE ... ESCAPE '\'`. */
const escapeLike = (text: string) => text.replaceAll(/[\\%_]/g, (c) => `\\${c}`)

/** An opaque list position: the last row's `updatedAt` and `id`. */
const encodeCursor = (row: { readonly updatedAt: number; readonly id: string }) =>
  `${row.updatedAt}.${row.id}`

const decodeCursor = (cursor: string | null) => {
  const match = cursor === null ? null : /^(\d+)\.(.+)$/.exec(cursor)
  return match === null ? null : { updatedAt: Number(match[1]), id: String(match[2]) }
}

interface Page {
  readonly cursor: string | null
  readonly limit: number
}

export const RecipeStoreD1 = Layer.effect(
  RecipeStore,
  Effect.gen(function* () {
    const db = yield* Db

    /** One page of the Recipes matching `where`, most recently edited first. */
    const listPage = (where: SQL | undefined, { cursor, limit }: Page) => {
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
          state: table.state,
          visibility: table.visibility,
          updatedAt: table.updatedAt,
        })
        .from(table)
        .where(
          and(
            where,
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
    }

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

      findMany: (ids) =>
        Effect.forEach(chunks([...new Set(ids)], MAX_BOUND_IDS), (chunk) =>
          db.select().from(table).where(inArray(table.id, chunk)).pipe(Effect.orDie),
        ).pipe(Effect.map((pages) => pages.flat().map(fromRow))),

      findLinkingTo: (id) =>
        db
          .select()
          .from(table)
          .where(
            sql`EXISTS (SELECT 1 FROM json_each(${table.ingredients}) WHERE json_extract(value, '$.linkedRecipeId') = ${id})`,
          )
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.map(fromRow)),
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

      listOwnedBy: (ownerId: MemberId, page) =>
        listPage(and(eq(table.ownerId, ownerId), isNull(table.deletedAt)), page),

      // Mirrors `recipeAccess` for a signed-in Member: their own, or Published and Public (never Deleted).
      listLinkable: (member, { query, ...page }) => {
        const words = query.trim()
        return listPage(
          and(
            isNull(table.deletedAt),
            or(
              eq(table.ownerId, member),
              and(eq(table.state, "published"), eq(table.visibility, "public")),
            ),
            words === ""
              ? undefined
              : sql`${table.title} LIKE ${`%${escapeLike(words)}%`} ESCAPE '\\'`,
          ),
          page,
        )
      },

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

      listDeletedBefore: (deletedBy, limit) =>
        db
          .select({ id: table.id })
          .from(table)
          .where(lte(table.deletedAt, deletedBy))
          .orderBy(asc(table.deletedAt), asc(table.id))
          .limit(limit)
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.map(({ id }) => RecipeId.make(id))),
          ),

      // What hangs off a Recipe row cascades with it. Chunked: D1 binds at
      // most 100 parameters per statement.
      erase: (ids) =>
        Effect.forEach(
          chunks(ids, MAX_BOUND_IDS),
          (chunk) => db.delete(table).where(inArray(table.id, chunk)).pipe(Effect.orDie),
          { discard: true },
        ),

      listDeletedBy: (ownerId) =>
        db
          .select({
            id: table.id,
            title: table.title,
            state: table.state,
            deletedAt: table.deletedAt,
          })
          .from(table)
          .where(and(eq(table.ownerId, ownerId), isNotNull(table.deletedAt)))
          .orderBy(desc(table.deletedAt), desc(table.id))
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.map((row) => decodeDeleted(row))),
          ),
    })
  }),
)
