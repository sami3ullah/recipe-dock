import type { SQL } from "drizzle-orm"
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import type { GroupId, MemberId } from "@recipe-dock/domain"
import {
  now,
  Recipe,
  RecipeId,
  RecipeState,
  RecipeStore,
  RecipeSummary,
  Sharing,
  Tag,
} from "@recipe-dock/domain"

import { Db } from "../db/db.ts"
import { groupRecipe, recipe as table } from "../db/schema.ts"

type Row = typeof table.$inferSelect

const decodeRecipe = Schema.decodeUnknownSync(Recipe)
const decodeSummary = Schema.decodeUnknownSync(RecipeSummary)
const decodeSharing = Schema.decodeUnknownSync(Sharing)
const decodeTags = Schema.decodeUnknownSync(Schema.Array(Tag))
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
    tips: row.tips,
    tags: row.tags,
    coverPhotoId: row.coverPhotoId,
    state: row.state,
    visibility: row.visibility,
    groupIds: row.groupIds,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    firstPublishedAt: row.firstPublishedAt,
    firstPublicAt: row.firstPublicAt,
    lastPublishedAt: row.lastPublishedAt,
    deletedAt: row.deletedAt,
    moderatorHiddenAt: row.moderatorHiddenAt,
    moderatorHideReason: row.moderatorHideReason,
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
  groupIds: recipe.groupIds,
  version: recipe.version,
  createdAt: recipe.createdAt,
  updatedAt: recipe.updatedAt,
  firstPublishedAt: recipe.firstPublishedAt,
  firstPublicAt: recipe.firstPublicAt,
  lastPublishedAt: recipe.lastPublishedAt,
  deletedAt: recipe.deletedAt,
  moderatorHiddenAt: recipe.moderatorHiddenAt,
  moderatorHideReason: recipe.moderatorHideReason,
})

/** D1 allows 100 bound parameters per query. */
const MAX_BOUND_IDS = 90

const chunks = <A>(items: ReadonlyArray<A>, size: number): Array<Array<A>> =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  )

/** Makes `%`, `_` and `\` in typed text match themselves in `LIKE ... ESCAPE '\'`. */
const escapeLike = (text: string) => text.replaceAll(/[\\%_]/g, (c) => `\\${c}`)

/** An opaque list position: the last row's sort time and `id`. */
const encodeCursor = (at: number, id: string) => `${at}.${id}`

const decodeCursor = (cursor: string | null) => {
  const match = cursor === null ? null : /^(\d+)\.(.+)$/.exec(cursor)
  return match === null ? null : { at: Number(match[1]), id: String(match[2]) }
}

interface Page {
  readonly cursor: string | null
  readonly limit: number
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
  tags: table.tags,
  coverPhotoId: table.coverPhotoId,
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
/** True when the Recipe's owner is not suspended. */
const ownerNotSuspended = sql`NOT EXISTS (SELECT 1 FROM member_profile WHERE member_profile.member_id = ${table.ownerId} AND member_profile.suspended_at IS NOT NULL)`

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

    /** One page of the Recipes matching `where`, most recently edited first. */
    const listPage = (where: SQL | undefined, { cursor, limit }: Page) => {
      const after = decodeCursor(cursor)
      return db
        .select(summaryColumns)
        .from(table)
        .where(
          and(
            where,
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
    }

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

      listOwnedBy: (ownerId: MemberId, page) =>
        listPage(and(eq(table.ownerId, ownerId), isNull(table.deletedAt)), page),

      listPublic: ({ cursor, limit }) => {
        const after = decodeCursor(cursor)
        return db
          .select({ ...summaryColumns, firstPublicAt: table.firstPublicAt })
          .from(table)
          .where(
            and(
              eq(table.state, "published"),
              eq(table.visibility, "public"),
              isNull(table.deletedAt),
              isNull(table.moderatorHiddenAt),
              ownerNotSuspended,
              isNotNull(table.firstPublicAt),
              after === null
                ? undefined
                : or(
                    lt(table.firstPublicAt, after.at),
                    and(eq(table.firstPublicAt, after.at), lt(table.id, after.id)),
                  ),
            ),
          )
          .orderBy(desc(table.firstPublicAt), desc(table.id))
          .limit(limit + 1)
          .pipe(
            Effect.orDie,
            Effect.map((rows) => {
              const page = rows.slice(0, limit)
              const last = page.at(-1)
              return {
                entries: page.flatMap(({ firstPublicAt, ...row }) =>
                  firstPublicAt === null ? [] : [{ recipe: summaryOf(row), firstPublicAt }],
                ),
                nextCursor:
                  rows.length > limit && last !== undefined && last.firstPublicAt !== null
                    ? encodeCursor(last.firstPublicAt, last.id)
                    : null,
              }
            }),
          )
      },

      listPublicSitemap: () =>
        db
          .select({
            id: table.id,
            updatedAt: table.updatedAt,
            firstPublicAt: table.firstPublicAt,
          })
          .from(table)
          .where(
            and(
              eq(table.state, "published"),
              eq(table.visibility, "public"),
              isNull(table.deletedAt),
              isNull(table.moderatorHiddenAt),
              ownerNotSuspended,
              isNotNull(table.firstPublicAt),
            ),
          )
          .orderBy(desc(table.firstPublicAt), desc(table.id))
          .pipe(
            Effect.orDie,
            Effect.map((rows) =>
              rows.flatMap(({ id, updatedAt, firstPublicAt }) =>
                firstPublicAt === null ? [] : [{ id: RecipeId.make(id), updatedAt, firstPublicAt }],
              ),
            ),
          ),

      // Mirrors `recipeAccess` for a signed-in Member: their own, Published and Public,
      // or Published and shared to a Group they are in (never Deleted, Moderator-hidden
      // for non-owners, or owned by a suspended Member).
      listLinkable: (member, { query, ...page }) => {
        const words = query.trim()
        return listPage(
          and(
            isNull(table.deletedAt),
            or(
              eq(table.ownerId, member),
              and(
                isNull(table.moderatorHiddenAt),
                ownerNotSuspended,
                eq(table.state, "published"),
                eq(table.visibility, "public"),
              ),
              and(
                isNull(table.moderatorHiddenAt),
                ownerNotSuspended,
                eq(table.state, "published"),
                eq(table.visibility, "group"),
                sql`EXISTS (SELECT 1 FROM group_recipe JOIN group_member ON group_member.group_id = group_recipe.group_id WHERE group_recipe.recipe_id = ${table.id} AND group_member.member_id = ${member})`,
              ),
            ),
            words === ""
              ? undefined
              : sql`${table.title} LIKE ${`%${escapeLike(words)}%`} ESCAPE '\\'`,
          ),
          page,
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
              isNull(table.deletedAt),
              isNull(table.moderatorHiddenAt),
              ownerNotSuspended,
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

      tagsUsedBy: (ownerId) =>
        db
          .selectDistinct({ tag: sql<string>`tag.value` })
          .from(sql`${table}, json_each(${table.tags}) as tag`)
          .where(and(eq(table.ownerId, ownerId), isNull(table.deletedAt)))
          .pipe(
            Effect.orDie,
            Effect.map((rows) => decodeTags(rows.map(({ tag }) => tag))),
          ),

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
