import type { SQL } from "drizzle-orm"
import { and, eq, exists, inArray, isNotNull, or, sql } from "drizzle-orm"
import type { Context } from "effect"

import type {
  FacetGroup,
  FilterState,
  MemberId,
  RecipeFilterScope,
  TimeThreshold,
} from "@recipe-dock/domain"

import type { Db } from "../db/db.ts"
import {
  recipe as table,
  recipeCuisine,
  recipeFoodCategory,
  recipeMealType,
  recipeTag,
} from "../db/schema.ts"
import {
  buildAccessibleCondition,
  buildScopeCondition,
  buildVisibleToMemberCondition,
} from "./recipe-filter-scopes.ts"

export { buildAccessibleCondition, buildScopeCondition, buildVisibleToMemberCondition }

export type DrizzleDb = Context.Service.Shape<typeof Db>

const escapeLike = (input: string): string =>
  input.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")

/**
 * Effective total minutes: `prep + cook` when either is set, falling back to
 * `total_time_minutes`.
 */
const effectiveTotalTimeSql = sql`COALESCE(
  CASE
    WHEN ${table.prepMinutes} IS NOT NULL OR ${table.cookMinutes} IS NOT NULL
    THEN COALESCE(${table.prepMinutes}, 0) + COALESCE(${table.cookMinutes}, 0)
    ELSE NULL
  END,
  ${table.totalTimeMinutes}
)`

export const buildTimeCondition = (threshold: TimeThreshold): SQL => {
  const hasTime = or(
    isNotNull(table.prepMinutes),
    isNotNull(table.cookMinutes),
    isNotNull(table.totalTimeMinutes),
  )!
  if (threshold === "15") return and(hasTime, sql`${effectiveTotalTimeSql} <= 15`)!
  if (threshold === "30") return and(hasTime, sql`${effectiveTotalTimeSql} <= 30`)!
  if (threshold === "45") return and(hasTime, sql`${effectiveTotalTimeSql} <= 45`)!
  if (threshold === "60") return and(hasTime, sql`${effectiveTotalTimeSql} <= 60`)!
  return and(hasTime, sql`${effectiveTotalTimeSql} > 60`)!
}

export const buildSearchCondition = (db: DrizzleDb, search: string): SQL | undefined => {
  const q = search.trim().toLowerCase()
  if (!q) return undefined
  const pattern = `%${escapeLike(q)}%`

  return or(
    sql`LOWER(${table.title}) LIKE ${pattern} ESCAPE '\\'`,
    sql`EXISTS (
      SELECT 1 FROM json_each(${table.ingredients}) ji
      WHERE LOWER(COALESCE(json_extract(ji.value, '$.name'), '')) LIKE ${pattern} ESCAPE '\\'
    )`,
    exists(
      db
        .select({ one: sql`1` })
        .from(recipeCuisine)
        .where(
          and(
            eq(recipeCuisine.recipeId, table.id),
            sql`LOWER(${recipeCuisine.cuisine}) LIKE ${pattern} ESCAPE '\\'`,
          ),
        ),
    ),
    exists(
      db
        .select({ one: sql`1` })
        .from(recipeMealType)
        .where(
          and(
            eq(recipeMealType.recipeId, table.id),
            sql`LOWER(${recipeMealType.mealType}) LIKE ${pattern} ESCAPE '\\'`,
          ),
        ),
    ),
    exists(
      db
        .select({ one: sql`1` })
        .from(recipeFoodCategory)
        .where(
          and(
            eq(recipeFoodCategory.recipeId, table.id),
            sql`LOWER(${recipeFoodCategory.foodCategory}) LIKE ${pattern} ESCAPE '\\'`,
          ),
        ),
    ),
    exists(
      db
        .select({ one: sql`1` })
        .from(recipeTag)
        .where(
          and(
            eq(recipeTag.recipeId, table.id),
            sql`LOWER(${recipeTag.tag}) LIKE ${pattern} ESCAPE '\\'`,
          ),
        ),
    ),
  )
}

export const buildFilterWhere = (
  db: DrizzleDb,
  memberId: MemberId,
  filters: FilterState,
  ignoreGroup?: FacetGroup,
  scope: RecipeFilterScope = { kind: "accessible" },
): SQL => {
  const conditions: SQL[] = [buildScopeCondition(db, memberId, scope)]

  const searchCond = buildSearchCondition(db, filters.search)
  if (searchCond) conditions.push(searchCond)

  if (ignoreGroup !== "time" && filters.time) {
    conditions.push(buildTimeCondition(filters.time))
  }

  if (ignoreGroup !== "mealType" && filters.mealType.length > 0) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(recipeMealType)
          .where(
            and(
              eq(recipeMealType.recipeId, table.id),
              inArray(recipeMealType.mealType, [...filters.mealType]),
            ),
          ),
      ),
    )
  }

  if (ignoreGroup !== "cuisine" && filters.cuisine.length > 0) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(recipeCuisine)
          .where(
            and(
              eq(recipeCuisine.recipeId, table.id),
              inArray(recipeCuisine.cuisine, [...filters.cuisine]),
            ),
          ),
      ),
    )
  }

  if (ignoreGroup !== "foodCategory" && filters.foodCategory.length > 0) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(recipeFoodCategory)
          .where(
            and(
              eq(recipeFoodCategory.recipeId, table.id),
              inArray(recipeFoodCategory.foodCategory, [...filters.foodCategory]),
            ),
          ),
      ),
    )
  }

  if (ignoreGroup !== "tag" && filters.tag.length > 0) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(recipeTag)
          .where(and(eq(recipeTag.recipeId, table.id), inArray(recipeTag.tag, [...filters.tag]))),
      ),
    )
  }

  return and(...conditions)!
}
