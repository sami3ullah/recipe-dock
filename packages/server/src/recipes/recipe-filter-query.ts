import { count, desc, eq } from "drizzle-orm"
import { Effect, Schema } from "effect"

import {
  CUISINES,
  FOOD_CATEGORIES,
  FilteredRecipeSummary,
  getTotalTime,
  isCuisine,
  isFoodCategory,
  isMealType,
  matchesTimeThreshold,
  MEAL_TYPES,
  TIME_THRESHOLDS,
  type AvailableFacetOptions,
  type FilteredRecipesResponse,
  type FilterState,
  type MemberId,
} from "@recipe-dock/domain"

import {
  memberProfile,
  recipe as table,
  recipeCuisine,
  recipeFoodCategory,
  recipeMealType,
  recipeTag,
  user,
} from "../db/schema.ts"
import {
  buildAccessibleCondition,
  buildFilterWhere,
  type DrizzleDb,
} from "./recipe-filter-conditions.ts"

const decodeFilteredSummary = Schema.decodeUnknownSync(FilteredRecipeSummary)

const toStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []

const loadFacetOptions = (db: DrizzleDb, memberId: MemberId, filters: FilterState) =>
  Effect.gen(function* () {
    const accessibleWhere = buildAccessibleCondition(db, memberId)
    const [
      timeCandidateRows,
      availMealRows,
      availCuisineRows,
      availFoodCatRows,
      availTagRows,
      allAccessibleTagRows,
    ] = yield* Effect.all(
      [
        db
          .select({
            prepMinutes: table.prepMinutes,
            cookMinutes: table.cookMinutes,
            totalTime: table.totalTimeMinutes,
          })
          .from(table)
          .where(buildFilterWhere(db, memberId, filters, "time")),
        db
          .selectDistinct({ value: recipeMealType.mealType })
          .from(recipeMealType)
          .innerJoin(table, eq(recipeMealType.recipeId, table.id))
          .where(buildFilterWhere(db, memberId, filters, "mealType")),
        db
          .selectDistinct({ value: recipeCuisine.cuisine })
          .from(recipeCuisine)
          .innerJoin(table, eq(recipeCuisine.recipeId, table.id))
          .where(buildFilterWhere(db, memberId, filters, "cuisine")),
        db
          .selectDistinct({ value: recipeFoodCategory.foodCategory })
          .from(recipeFoodCategory)
          .innerJoin(table, eq(recipeFoodCategory.recipeId, table.id))
          .where(buildFilterWhere(db, memberId, filters, "foodCategory")),
        db
          .select({ value: recipeTag.tag, cnt: count() })
          .from(recipeTag)
          .innerJoin(table, eq(recipeTag.recipeId, table.id))
          .where(buildFilterWhere(db, memberId, filters, "tag"))
          .groupBy(recipeTag.tag),
        db
          .select({ value: recipeTag.tag, cnt: count() })
          .from(recipeTag)
          .innerJoin(table, eq(recipeTag.recipeId, table.id))
          .where(accessibleWhere)
          .groupBy(recipeTag.tag),
      ],
      { concurrency: "unbounded" },
    ).pipe(Effect.orDie)

    const timeTotals = timeCandidateRows
      .map((r) => getTotalTime(r))
      .filter((t): t is number => t !== null)

    const availableTime = TIME_THRESHOLDS.filter(
      (threshold) =>
        filters.time === threshold || timeTotals.some((t) => matchesTimeThreshold(t, threshold)),
    )

    const availMealSet = new Set(availMealRows.map((r) => r.value))
    for (const selected of filters.mealType) availMealSet.add(selected)

    const availCuisineSet = new Set(availCuisineRows.map((r) => r.value))
    for (const selected of filters.cuisine) availCuisineSet.add(selected)

    const availFoodCatSet = new Set(availFoodCatRows.map((r) => r.value))
    for (const selected of filters.foodCategory) availFoodCatSet.add(selected)

    const availTagMap = new Map<string, number>()
    for (const row of availTagRows) availTagMap.set(row.value, row.cnt)
    for (const selected of filters.tag) {
      if (!availTagMap.has(selected)) availTagMap.set(selected, 0)
    }

    const availableTags = [...availTagMap.entries()]
      .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([t]) => t)

    const accessibleTags = [...allAccessibleTagRows]
      .toSorted((a, b) => b.cnt - a.cnt || a.value.localeCompare(b.value))
      .map((r) => r.value)

    const availableOptions: AvailableFacetOptions = {
      time: availableTime,
      mealType: MEAL_TYPES.filter((m) => availMealSet.has(m)),
      cuisine: CUISINES.filter((c) => availCuisineSet.has(c)),
      foodCategory: FOOD_CATEGORIES.filter((f) => availFoodCatSet.has(f)),
      tag: availableTags,
    }

    return { availableOptions, accessibleTags }
  })

export const listAccessibleFilteredQuery = (
  db: DrizzleDb,
  memberId: MemberId,
  filters: FilterState,
  pagination: { readonly page: number; readonly pageSize: number },
): Effect.Effect<FilteredRecipesResponse> =>
  Effect.gen(function* () {
    const { page, pageSize } = pagination
    const offset = (page - 1) * pageSize
    const accessibleWhere = buildAccessibleCondition(db, memberId)
    const filteredWhere = buildFilterWhere(db, memberId, filters)

    const [[totalAccessibleRow], [totalRow], pageRows, { availableOptions, accessibleTags }] =
      yield* Effect.all(
        [
          db.select({ total: count() }).from(table).where(accessibleWhere).pipe(Effect.orDie),
          db.select({ total: count() }).from(table).where(filteredWhere).pipe(Effect.orDie),
          db
            .select({
              id: table.id,
              ownerId: table.ownerId,
              ownerName: user.name,
              ownerDisplayName: memberProfile.displayName,
              title: table.title,
              description: table.description,
              yieldCount: table.yieldCount,
              yieldNoun: table.yieldNoun,
              prepMinutes: table.prepMinutes,
              cookMinutes: table.cookMinutes,
              totalTime: table.totalTimeMinutes,
              mealTypes: table.mealTypes,
              cuisines: table.cuisines,
              foodCategories: table.foodCategories,
              tags: table.tags,
              coverPhotoId: table.coverPhotoId,
              state: table.state,
              visibility: table.visibility,
              updatedAt: table.updatedAt,
            })
            .from(table)
            .innerJoin(user, eq(table.ownerId, user.id))
            .leftJoin(memberProfile, eq(table.ownerId, memberProfile.memberId))
            .where(filteredWhere)
            .orderBy(desc(table.updatedAt), desc(table.id))
            .limit(pageSize)
            .offset(offset)
            .pipe(Effect.orDie),
          loadFacetOptions(db, memberId, filters),
        ],
        { concurrency: "unbounded" },
      )

    const items = pageRows.map((row) =>
      decodeFilteredSummary({
        id: row.id,
        ownerId: row.ownerId,
        title: row.title,
        description: row.description,
        yield:
          row.yieldCount === null || row.yieldNoun === null
            ? null
            : { count: row.yieldCount, noun: row.yieldNoun },
        prepMinutes: row.prepMinutes,
        cookMinutes: row.cookMinutes,
        totalTime: row.totalTime,
        totalMinutes: getTotalTime(row),
        mealTypes: toStringArray(row.mealTypes).filter(isMealType),
        cuisines: toStringArray(row.cuisines).filter(isCuisine),
        foodCategories: toStringArray(row.foodCategories).filter(isFoodCategory),
        tags: toStringArray(row.tags),
        coverPhotoId: row.coverPhotoId,
        state: row.state,
        visibility: row.visibility,
        sharedBy: row.ownerId === memberId ? null : (row.ownerDisplayName ?? row.ownerName),
        updatedAt: row.updatedAt,
      }),
    )

    const totalAccessible = totalAccessibleRow?.total ?? 0
    const total = totalRow?.total ?? 0
    const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize)

    return {
      items,
      total,
      totalAccessible,
      page,
      pageSize,
      totalPages,
      availableOptions,
      accessibleTags,
    }
  })

export const getAccessibleTagSet = (
  db: DrizzleDb,
  memberId: MemberId,
): Effect.Effect<Set<string>> =>
  db
    .selectDistinct({ tag: recipeTag.tag })
    .from(recipeTag)
    .innerJoin(table, eq(recipeTag.recipeId, table.id))
    .where(buildAccessibleCondition(db, memberId))
    .pipe(
      Effect.orDie,
      Effect.map((rows) => new Set(rows.map((r) => r.tag))),
    )
