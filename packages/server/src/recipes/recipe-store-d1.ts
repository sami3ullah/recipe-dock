import type { SQL } from "drizzle-orm"
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import type { GroupId, MemberId, TotalTimeRange } from "@recipe-dock/domain"
import {
  ftsMatchExpression,
  ftsTitleMatchExpression,
  MemberId as MemberIdSchema,
  now,
  Recipe,
  RecipeId,
  RecipeState,
  RecipeStore,
  RecipeSummary,
  searchTerms,
  Sharing,
  Tag,
  totalTimeRangeBounds,
  wordPrefixMatches,
} from "@recipe-dock/domain"

import { decodeCursor, encodeCursor } from "../db/cursor.ts"
import { Db } from "../db/db.ts"
import { groupRecipe, recipe as table } from "../db/schema.ts"
import { listAccessibleFilteredQuery } from "./recipe-filter-query.ts"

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
    prepMinutes: row.prepMinutes,
    cookMinutes: row.cookMinutes,
    ingredientSections: row.ingredientSections,
    ingredients: row.ingredients,
    steps: row.steps,
    tips: row.tips,
    mealTypes: row.mealTypes,
    cuisines: row.cuisines,
    foodCategories: row.foodCategories,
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
    originalId: row.originalId,
    importId: row.importId,
    markedSpots: row.markedSpots,
    checkedAgainstOriginalAt: row.checkedAgainstOriginalAt,
  })

const toRow = (recipe: Recipe): Row => ({
  id: recipe.id,
  ownerId: recipe.ownerId,
  title: recipe.title,
  description: recipe.description,
  yieldCount: recipe.yield?.count ?? null,
  yieldNoun: recipe.yield?.noun ?? null,
  totalTimeMinutes: recipe.totalTime,
  prepMinutes: recipe.prepMinutes,
  cookMinutes: recipe.cookMinutes,
  ingredientSections: recipe.ingredientSections,
  ingredients: recipe.ingredients,
  steps: recipe.steps,
  tips: recipe.tips,
  mealTypes: recipe.mealTypes,
  cuisines: recipe.cuisines,
  foodCategories: recipe.foodCategories,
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
  originalId: recipe.originalId,
  importId: recipe.importId,
  markedSpots: recipe.markedSpots,
  checkedAgainstOriginalAt: recipe.checkedAgainstOriginalAt,
})

/** D1 allows 100 bound parameters per query. */
const MAX_BOUND_IDS = 90

const chunks = <A>(items: ReadonlyArray<A>, size: number): Array<Array<A>> =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  )

/** Makes `%`, `_` and `\` in typed text match themselves in `LIKE ... ESCAPE '\'`. */
const escapeLike = (text: string) => text.replaceAll(/[\\%_]/g, (c) => `\\${c}`)

const encodeSearchCursor = (tier: number, titleRank: number, updatedAt: number, id: string) =>
  `${tier}.${titleRank}.${updatedAt}.${id}`

const decodeSearchCursor = (cursor: string | null) => {
  const match = cursor === null ? null : /^(\d+)\.(\d+)\.(\d+)\.(.+)$/.exec(cursor)
  return match === null
    ? null
    : {
        tier: Number(match[1]),
        titleRank: Number(match[2]),
        updatedAt: Number(match[3]),
        id: String(match[4]),
      }
}

const parseJson = (value: unknown): unknown => {
  if (typeof value !== "string") return value
  try {
    return JSON.parse(value)
  } catch {
    return []
  }
}

const totalTimeWhere = (range: TotalTimeRange | null | undefined): SQL | undefined => {
  if (range === null || range === undefined) return undefined
  const { minMinutes, maxMinutes } = totalTimeRangeBounds(range)
  if (minMinutes !== null && maxMinutes !== null) {
    return and(gte(table.totalTimeMinutes, minMinutes), lte(table.totalTimeMinutes, maxMinutes))
  }
  if (maxMinutes !== null) return lte(table.totalTimeMinutes, maxMinutes)
  if (minMinutes !== null) return gte(table.totalTimeMinutes, minMinutes)
  return undefined
}

const totalTimeClause = (
  range: TotalTimeRange | null,
): { readonly sql: string; readonly params: ReadonlyArray<number> } => {
  if (range === null) return { sql: "", params: [] }
  const { minMinutes, maxMinutes } = totalTimeRangeBounds(range)
  if (minMinutes !== null && maxMinutes !== null) {
    return {
      sql: " and r.total_time_minutes >= ? and r.total_time_minutes <= ?",
      params: [minMinutes, maxMinutes],
    }
  }
  if (maxMinutes !== null) return { sql: " and r.total_time_minutes <= ?", params: [maxMinutes] }
  if (minMinutes !== null) return { sql: " and r.total_time_minutes >= ?", params: [minMinutes] }
  return { sql: "", params: [] }
}

const searchScopeClause = (
  member: MemberId,
  groupId: GroupId | null,
): { readonly sql: string; readonly params: ReadonlyArray<string> } =>
  groupId !== null
    ? {
        sql: ` and exists (select 1 from group_recipe gr where gr.recipe_id = r.id and gr.group_id = ?)
          and (r.owner_id = ? or (r.moderator_hidden_at is null and not exists (
            select 1 from member_profile mp_susp
            where mp_susp.member_id = r.owner_id and (mp_susp.suspended_at is not null or mp_susp.deletion_scheduled_at is not null)
          )))`,
        params: [groupId, member],
      }
    : {
        sql: ` and (r.owner_id = ? or (r.moderator_hidden_at is null and not exists (
          select 1 from member_profile mp_susp
          where mp_susp.member_id = r.owner_id and (mp_susp.suspended_at is not null or mp_susp.deletion_scheduled_at is not null)
        ) and (r.visibility = 'public' or (r.visibility = 'group' and exists (
          select 1 from group_recipe gr
          join group_member gm on gm.group_id = gr.group_id
          where gr.recipe_id = r.id and gm.member_id = ?
        )))))`,
        params: [member, member],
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
/**
 * Brings `recipe_fts` in line with the winning Recipe row: Published,
 * non-Deleted Recipes are indexed by title, Ingredient names, Tags and
 * author name. Drafts, Deleted Recipes and Step text are never indexed.
 */
const syncFtsSql = [
  `delete from recipe_fts where recipe_id = ?`,
  `insert into recipe_fts (recipe_id, title, ingredients, tags, author_name)
     select
       r.id,
       r.title,
       coalesce((select group_concat(json_extract(value, '$.name'), ' ') from json_each(r.ingredients)), ''),
       coalesce((select group_concat(value, ' ') from json_each(r.tags)), ''),
       coalesce(mp.display_name, u.name, '')
     from recipe r
     join user u on u.id = r.owner_id
     left join member_profile mp on mp.member_id = r.owner_id
     where r.id = ? and r.state = 'published' and r.deleted_at is null`,
] as const

/**
 * Brings the normalized facet & tag tables in line with the winning Recipe row,
 * inside the same atomic D1 batch as the write.
 */
const syncFacetsSql = [
  `delete from recipe_meal_type where recipe_id = ?`,
  `insert or ignore into recipe_meal_type (recipe_id, meal_type)
     select ?, value from json_each((select meal_types from recipe where id = ?))
     where typeof(value) = 'text' and length(value) > 0`,
  `delete from recipe_cuisine where recipe_id = ?`,
  `insert or ignore into recipe_cuisine (recipe_id, cuisine)
     select ?, value from json_each((select cuisines from recipe where id = ?))
     where typeof(value) = 'text' and length(value) > 0`,
  `delete from recipe_food_category where recipe_id = ?`,
  `insert or ignore into recipe_food_category (recipe_id, food_category)
     select ?, value from json_each((select food_categories from recipe where id = ?))
     where typeof(value) = 'text' and length(value) > 0`,
  `delete from recipe_tag where recipe_id = ?`,
  `insert or ignore into recipe_tag (recipe_id, tag)
     select ?, value from json_each((select tags from recipe where id = ?))
     where typeof(value) = 'text' and length(value) > 0`,
] as const

/** True when the Recipe's owner is neither suspended nor pending Account Deletion. */
const ownerNotSuspended = sql`NOT EXISTS (SELECT 1 FROM member_profile WHERE member_profile.member_id = ${table.ownerId} AND (member_profile.suspended_at IS NOT NULL OR member_profile.deletion_scheduled_at IS NOT NULL))`

export const RecipeStoreD1 = Layer.effect(
  RecipeStore,
  Effect.gen(function* () {
    const db = yield* Db
    const client = db.$client

    /** Runs `write`, the `group_recipe` sync and the `recipe_fts` sync as one atomic D1 batch. */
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
          client.unsafe(syncFtsSql[0], [id]),
          client.unsafe(syncFtsSql[1], [id]),
          client.unsafe(syncFacetsSql[0], [id]),
          client.unsafe(syncFacetsSql[1], [id, id]),
          client.unsafe(syncFacetsSql[2], [id]),
          client.unsafe(syncFacetsSql[3], [id, id]),
          client.unsafe(syncFacetsSql[4], [id]),
          client.unsafe(syncFacetsSql[5], [id, id]),
          client.unsafe(syncFacetsSql[6], [id]),
          client.unsafe(syncFacetsSql[7], [id, id]),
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

      listOwnedBy: (ownerId: MemberId, { totalTime, ...page }) =>
        listPage(
          and(eq(table.ownerId, ownerId), isNull(table.deletedAt), totalTimeWhere(totalTime)),
          page,
        ),

      listVisibleByOwner: (ownerId: MemberId, viewerId: MemberId, { totalTime, ...page }) =>
        listPage(
          and(
            eq(table.ownerId, ownerId),
            eq(table.state, "published"),
            isNull(table.deletedAt),
            isNull(table.moderatorHiddenAt),
            totalTimeWhere(totalTime),
            viewerId === ownerId
              ? undefined
              : or(
                  eq(table.visibility, "public"),
                  and(
                    eq(table.visibility, "group"),
                    sql`EXISTS (SELECT 1 FROM group_recipe JOIN group_member ON group_member.group_id = group_recipe.group_id WHERE group_recipe.recipe_id = ${table.id} AND group_member.member_id = ${viewerId})`,
                  ),
                ),
          ),
          page,
        ),

      listAllOwnedBy: (ownerId: MemberId) =>
        db
          .select()
          .from(table)
          .where(eq(table.ownerId, ownerId))
          .orderBy(desc(table.updatedAt), desc(table.id))
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.map(fromRow)),
          ),

      listPublic: ({ cursor, limit, totalTime }) => {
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
              totalTimeWhere(totalTime),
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

      listSharedTo: (groupId: GroupId, { cursor, limit, totalTime }) => {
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
              totalTimeWhere(totalTime),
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
          (chunk) => {
            const del = db.delete(table).where(inArray(table.id, chunk)).toSQL()
            const placeholders = chunk.map(() => "?").join(", ")
            return client
              .batch([
                client.unsafe(`delete from recipe_fts where recipe_id in (${placeholders})`, chunk),
                client.unsafe(del.sql, del.params),
              ])
              .pipe(Effect.orDie)
          },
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

      search: (member, { query, groupId, totalTime, cursor, limit }) => {
        const matchExpr = ftsMatchExpression(query)
        const titleMatchExpr = ftsTitleMatchExpression(query)
        if (matchExpr === null || titleMatchExpr === null) {
          return Effect.succeed({ recipes: [], totalCount: 0, nextCursor: null })
        }
        const scope = searchScopeClause(member, groupId)
        const time = totalTimeClause(totalTime)
        const after = decodeSearchCursor(cursor)
        const cursorSql =
          after === null
            ? ""
            : ` where (tier > ? or (tier = ? and (titleRank > ? or (titleRank = ? and (updatedAt < ? or (updatedAt = ? and id < ?))))))`
        const cursorParams =
          after === null
            ? []
            : [
                after.tier,
                after.tier,
                after.titleRank,
                after.titleRank,
                after.updatedAt,
                after.updatedAt,
                after.id,
              ]

        const listSql = `
          with matched as (
            select
              r.id,
              r.owner_id as ownerId,
              r.title,
              r.description,
              r.yield_count as yieldCount,
              r.yield_noun as yieldNoun,
              r.total_time_minutes as totalTime,
              r.tags,
              r.cover_photo_id as coverPhotoId,
              r.state,
              r.visibility,
              r.updated_at as updatedAt,
              case
                when r.owner_id = ? then 0
                when exists (
                  select 1 from group_recipe gr
                  join group_member gm on gm.group_id = gr.group_id
                  where gr.recipe_id = r.id and gm.member_id = ?
                ) then 1
                else 2
              end as tier,
              case
                when r.id in (select recipe_id from recipe_fts where recipe_fts match ?) then 0
                else 1
              end as titleRank
            from recipe_fts f
            join recipe r on r.id = f.recipe_id
            where recipe_fts match ?
              and r.state = 'published'
              and r.deleted_at is null
              ${scope.sql}
              ${time.sql}
          )
          select * from matched
          ${cursorSql}
          order by tier asc, titleRank asc, updatedAt desc, id desc
          limit ?`

        const countSql = `
          select count(*) as total
          from recipe_fts f
          join recipe r on r.id = f.recipe_id
          where recipe_fts match ?
            and r.state = 'published'
            and r.deleted_at is null
            ${scope.sql}
            ${time.sql}`

        type SearchRow = {
          readonly id: string
          readonly ownerId: string
          readonly title: string
          readonly description: string
          readonly yieldCount: number | null
          readonly yieldNoun: string | null
          readonly totalTime: number | null
          readonly tags: unknown
          readonly coverPhotoId: string | null
          readonly state: string
          readonly visibility: string | null
          readonly updatedAt: number
          readonly tier: number
          readonly titleRank: number
        }

        return client
          .batch([
            client.unsafe<SearchRow>(listSql, [
              member,
              member,
              titleMatchExpr,
              matchExpr,
              ...scope.params,
              ...time.params,
              ...cursorParams,
              limit + 1,
            ]),
            client.unsafe<{ readonly total: number }>(countSql, [
              matchExpr,
              ...scope.params,
              ...time.params,
            ]),
          ])
          .pipe(
            Effect.orDie,
            Effect.map(([rows, countRows]) => {
              const page = rows.slice(0, limit)
              const last = page.at(-1)
              const totalCount = countRows[0]?.total ?? 0
              return {
                recipes: page.map(({ tier: _t, titleRank: _tr, tags, ...row }) =>
                  summaryOf({ ...row, tags: parseJson(tags) }),
                ),
                totalCount,
                nextCursor:
                  rows.length > limit && last !== undefined
                    ? encodeSearchCursor(last.tier, last.titleRank, last.updatedAt, last.id)
                    : null,
              }
            }),
          )
      },

      searchSuggestions: (member, { query, groupId, totalTime }) => {
        const matchExpr = ftsMatchExpression(query)
        const titleMatchExpr = ftsTitleMatchExpression(query)
        const terms = searchTerms(query)
        if (matchExpr === null || titleMatchExpr === null || terms.length === 0) {
          return Effect.succeed({
            count: 0,
            recipes: [],
            tags: [],
            ingredients: [],
            peopleIds: [],
          })
        }
        const scope = searchScopeClause(member, groupId)
        const time = totalTimeClause(totalTime)

        const rowsSql = `
          select
            r.id,
            r.owner_id as ownerId,
            r.title,
            r.description,
            r.yield_count as yieldCount,
            r.yield_noun as yieldNoun,
            r.total_time_minutes as totalTime,
            r.tags,
            r.ingredients,
            r.cover_photo_id as coverPhotoId,
            r.state,
            r.visibility,
            r.updated_at as updatedAt,
            f.author_name as authorName,
            case
              when r.owner_id = ? then 0
              when exists (
                select 1 from group_recipe gr
                join group_member gm on gm.group_id = gr.group_id
                where gr.recipe_id = r.id and gm.member_id = ?
              ) then 1
              else 2
            end as tier,
            case
              when r.id in (select recipe_id from recipe_fts where recipe_fts match ?) then 0
              else 1
            end as titleRank
          from recipe_fts f
          join recipe r on r.id = f.recipe_id
          where recipe_fts match ?
            and r.state = 'published'
            and r.deleted_at is null
            ${scope.sql}
            ${time.sql}
          order by tier asc, titleRank asc, r.updated_at desc, r.id desc
          limit 50`

        const countSql = `
          select count(*) as total
          from recipe_fts f
          join recipe r on r.id = f.recipe_id
          where recipe_fts match ?
            and r.state = 'published'
            and r.deleted_at is null
            ${scope.sql}
            ${time.sql}`

        type SuggestionRow = {
          readonly id: string
          readonly ownerId: string
          readonly title: string
          readonly description: string
          readonly yieldCount: number | null
          readonly yieldNoun: string | null
          readonly totalTime: number | null
          readonly tags: unknown
          readonly ingredients: unknown
          readonly coverPhotoId: string | null
          readonly state: string
          readonly visibility: string | null
          readonly updatedAt: number
          readonly authorName: string
        }

        return client
          .batch([
            client.unsafe<SuggestionRow>(rowsSql, [
              member,
              member,
              titleMatchExpr,
              matchExpr,
              ...scope.params,
              ...time.params,
            ]),
            client.unsafe<{ readonly total: number }>(countSql, [
              matchExpr,
              ...scope.params,
              ...time.params,
            ]),
          ])
          .pipe(
            Effect.orDie,
            Effect.map(([rows, countRows]) => {
              const totalCount = countRows[0]?.total ?? 0
              const recipes = rows
                .slice(0, 5)
                .map(({ ingredients: _i, authorName: _a, tags, ...row }) =>
                  summaryOf({ ...row, tags: parseJson(tags) }),
                )

              const seenTags = new Set<string>()
              const tags: Array<string> = []
              const seenIngredients = new Set<string>()
              const ingredients: Array<string> = []
              const seenPeople = new Set<string>()
              const peopleIds: Array<MemberId> = []

              for (const row of rows) {
                const rowTags = parseJson(row.tags)
                if (Array.isArray(rowTags)) {
                  for (const tag of rowTags) {
                    if (
                      typeof tag === "string" &&
                      tags.length < 5 &&
                      !seenTags.has(tag) &&
                      wordPrefixMatches(tag, terms)
                    ) {
                      seenTags.add(tag)
                      tags.push(tag)
                    }
                  }
                }
                const rowIngredients = parseJson(row.ingredients)
                if (Array.isArray(rowIngredients)) {
                  for (const item of rowIngredients) {
                    if (
                      typeof item === "object" &&
                      item !== null &&
                      "name" in item &&
                      typeof item.name === "string" &&
                      ingredients.length < 5
                    ) {
                      const key = item.name.toLowerCase()
                      if (!seenIngredients.has(key) && wordPrefixMatches(item.name, terms)) {
                        seenIngredients.add(key)
                        ingredients.push(item.name)
                      }
                    }
                  }
                }
                if (
                  peopleIds.length < 5 &&
                  !seenPeople.has(row.ownerId) &&
                  wordPrefixMatches(row.authorName, terms)
                ) {
                  seenPeople.add(row.ownerId)
                  peopleIds.push(MemberIdSchema.make(row.ownerId))
                }
              }

              return { count: totalCount, recipes, tags, ingredients, peopleIds }
            }),
          )
      },

      listAccessibleFiltered: (memberId, filters, pagination, scope) =>
        listAccessibleFilteredQuery(db, memberId, filters, pagination, scope),
    })
  }),
)
