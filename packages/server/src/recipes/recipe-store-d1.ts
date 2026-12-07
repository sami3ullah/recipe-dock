import { and, desc, eq, isNotNull, lt, or } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import type { GroupId, MemberId, RecipeId } from "@recipe-dock/domain"
import { now, Recipe, RecipeStore, RecipeSummary, Sharing } from "@recipe-dock/domain"

import { Db } from "../db/db.ts"
import { groupRecipe, recipe as table } from "../db/schema.ts"

type Row = typeof table.$inferSelect

const decodeRecipe = Schema.decodeUnknownSync(Recipe)
const decodeSummary = Schema.decodeUnknownSync(RecipeSummary)
const decodeSharing = Schema.decodeUnknownSync(Sharing)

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
    groupIds: row.groupIds,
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
  state: recipe.state,
  visibility: recipe.visibility,
  groupIds: recipe.groupIds,
  version: recipe.version,
  createdAt: recipe.createdAt,
  updatedAt: recipe.updatedAt,
  firstPublishedAt: recipe.firstPublishedAt,
  firstPublicAt: recipe.firstPublicAt,
  lastPublishedAt: recipe.lastPublishedAt,
})

/** An opaque list position: the last row's sort time and `id`. */
const encodeCursor = (at: number, id: string) => `${at}.${id}`

const decodeCursor = (cursor: string | null) => {
  const match = cursor === null ? null : /^(\d+)\.(.+)$/.exec(cursor)
  return match === null ? null : { at: Number(match[1]), id: String(match[2]) }
}

/** The columns a list row needs. */
const summaryColumns = {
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
}

const summaryOf = ({
  yieldCount,
  yieldNoun,
  ...row
}: {
  readonly yieldCount: number | null
  readonly yieldNoun: string | null
  readonly [column: string]: unknown
}) => decodeSummary({ ...row, yield: yieldOf({ yieldCount, yieldNoun }) })

/** The Group ids in a Recipe row's `group_ids`, as an SQL subquery on the bound recipe id. */
const groupIdsOfRecipe =
  "(select value from json_each((select group_ids from recipe where id = ?)))"

/**
 * Brings `group_recipe` in line with the Recipe row's `group_ids`, whatever
 * that row holds once the write before it ran. So a write that lost a
 * version race can't leave the index out of step with the winner. A Recipe
 * newly shared to a Group gets `sharedAt`; Groups that are gone are skipped.
 */
const syncGroupsSql = [
  `delete from group_recipe where recipe_id = ? and group_id not in ${groupIdsOfRecipe}`,
  `insert or ignore into group_recipe (group_id, recipe_id, shared_at)
     select id, ?, ? from groups where id in ${groupIdsOfRecipe}`,
] as const

export const RecipeStoreD1 = Layer.effect(
  RecipeStore,
  Effect.gen(function* () {
    const db = yield* Db
    const client = db.$client

    /** Runs `write` and the `group_recipe` sync as one atomic D1 batch; returns `write`'s rows. */
    const writeWithGroups = (
      write: { readonly sql: string; readonly params: ReadonlyArray<unknown> },
      id: RecipeId,
    ) =>
      Effect.gen(function* () {
        const sharedAt = yield* now
        const [rows] = yield* client.batch([
          client.unsafe(write.sql, write.params),
          client.unsafe(syncGroupsSql[0], [id, id]),
          client.unsafe(syncGroupsSql[1], [id, sharedAt, id]),
        ])
        return rows
      }).pipe(Effect.orDie)

    return RecipeStore.of({
      insert: (recipe) =>
        writeWithGroups(db.insert(table).values(toRow(recipe)).toSQL(), recipe.id).pipe(
          Effect.asVoid,
        ),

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
        writeWithGroups(
          db
            .update(table)
            .set(toRow(recipe))
            .where(and(eq(table.id, recipe.id), eq(table.version, baseVersion)))
            .returning({ id: table.id })
            .toSQL(),
          recipe.id,
        ).pipe(
          Effect.map((rows) => (rows.length === 0 ? ("stale" as const) : ("written" as const))),
        ),

      listOwnedBy: (ownerId: MemberId, { cursor, limit }) => {
        const after = decodeCursor(cursor)
        return db
          .select(summaryColumns)
          .from(table)
          .where(
            and(
              eq(table.ownerId, ownerId),
              after === null
                ? undefined
                : or(
                    lt(table.updatedAt, after.at),
                    and(eq(table.updatedAt, after.at), lt(table.id, after.id)),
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
                recipes: page.map(summaryOf),
                nextCursor:
                  rows.length > limit && last !== undefined
                    ? encodeCursor(last.updatedAt, last.id)
                    : null,
              }
            }),
          )
      },

      lastUsedSharing: (ownerId) =>
        db
          .select({ visibility: table.visibility, groupIds: table.groupIds })
          .from(table)
          .where(and(eq(table.ownerId, ownerId), isNotNull(table.lastPublishedAt)))
          .orderBy(desc(table.lastPublishedAt))
          .limit(1)
          .pipe(
            Effect.orDie,
            Effect.map(([row]) => (row === undefined ? null : decodeSharing(row))),
          ),

      listSharedTo: (groupId: GroupId, { cursor, limit }) => {
        const after = decodeCursor(cursor)
        return db
          .select({ ...summaryColumns, sharedAt: groupRecipe.sharedAt })
          .from(groupRecipe)
          .innerJoin(table, eq(table.id, groupRecipe.recipeId))
          .where(
            and(
              eq(groupRecipe.groupId, groupId),
              eq(table.state, "published"),
              after === null
                ? undefined
                : or(
                    lt(groupRecipe.sharedAt, after.at),
                    and(eq(groupRecipe.sharedAt, after.at), lt(groupRecipe.recipeId, after.id)),
                  ),
            ),
          )
          .orderBy(desc(groupRecipe.sharedAt), desc(groupRecipe.recipeId))
          .limit(limit + 1)
          .pipe(
            Effect.orDie,
            Effect.map((rows) => {
              const page = rows.slice(0, limit)
              const last = page.at(-1)
              return {
                entries: page.map(({ sharedAt, ...row }) => ({
                  recipe: summaryOf(row),
                  sharedAt,
                })),
                nextCursor:
                  rows.length > limit && last !== undefined
                    ? encodeCursor(last.sharedAt, last.id)
                    : null,
              }
            }),
          )
      },

      sharedTo: (groupId: GroupId, ownerId: MemberId | null) =>
        db
          .select({ recipe: table })
          .from(groupRecipe)
          .innerJoin(table, eq(table.id, groupRecipe.recipeId))
          .where(
            and(
              eq(groupRecipe.groupId, groupId),
              ownerId === null ? undefined : eq(table.ownerId, ownerId),
            ),
          )
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.map(({ recipe }) => fromRow(recipe))),
          ),
    })
  }),
)
