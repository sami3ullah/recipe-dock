import type { Visibility } from "@recipe-dock/domain"

import {
  type Cuisine,
  type FoodCategory,
  isCuisine,
  isFoodCategory,
  isMealType,
  type MealType,
} from "../packages/domain/src/recipe-filters.ts"
import {
  totalTimeMinutes,
  type TotalTimeMinutes,
} from "../packages/domain/src/recipe-total-time.ts"
import { type Unit, units } from "../packages/domain/src/recipe-units.ts"

export interface SeedIngredientSpec {
  readonly name: string
  readonly quantity?: number
  readonly unit?: Unit
  readonly note?: string
}

export interface SeedRecipeSpec {
  readonly title: string
  readonly description: string
  readonly yield: { readonly count: number; readonly noun: string } | null
  readonly totalTime: TotalTimeMinutes | null
  readonly prepMinutes?: number | null
  readonly cookMinutes?: number | null
  readonly mealTypes: ReadonlyArray<MealType>
  readonly cuisines: ReadonlyArray<Cuisine>
  readonly foodCategories: ReadonlyArray<FoodCategory>
  readonly tags: ReadonlyArray<string>
  readonly visibility?: Visibility
  readonly groups?: ReadonlyArray<string>
  readonly ingredients: ReadonlyArray<SeedIngredientSpec>
  readonly steps: ReadonlyArray<string>
}

export interface SeedDataFile {
  readonly aisha: ReadonlyArray<SeedRecipeSpec>
  readonly bilal: ReadonlyArray<SeedRecipeSpec>
  readonly sofia: ReadonlyArray<SeedRecipeSpec>
}

const unitSet: ReadonlySet<string> = new Set(units)
const totalTimeSet: ReadonlySet<number> = new Set(totalTimeMinutes)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isUnit = (value: string): value is Unit => unitSet.has(value)

const isTotalTime = (value: number): value is TotalTimeMinutes => totalTimeSet.has(value)

const isVisibility = (value: string): value is Visibility =>
  value === "private" || value === "group" || value === "public"

const expectString = (value: unknown, field: string): string => {
  if (typeof value !== "string") throw new Error(`Expected string for ${field}`)
  return value
}

const expectStringArray = (value: unknown, field: string): ReadonlyArray<string> => {
  if (!Array.isArray(value) || !value.every((v) => typeof v === "string")) {
    throw new Error(`Expected string[] for ${field}`)
  }
  return value
}

const expectTypedArray = <T extends string>(
  value: unknown,
  guard: (item: string) => item is T,
  field: string,
): ReadonlyArray<T> => {
  const strings = expectStringArray(value, field)
  const result: Array<T> = []
  for (const item of strings) {
    if (!guard(item)) throw new Error(`Invalid value "${item}" in ${field}`)
    result.push(item)
  }
  return result
}

const parseIngredient = (raw: unknown, context: string): SeedIngredientSpec => {
  if (!isRecord(raw)) throw new Error(`Expected object for ${context}`)
  const name = expectString(raw["name"], `${context}.name`)
  const quantity = raw["quantity"]
  const unit = raw["unit"]
  const note = raw["note"]
  if (quantity !== undefined && typeof quantity !== "number") {
    throw new Error(`Expected number for ${context}.quantity`)
  }
  if (unit !== undefined && (typeof unit !== "string" || !isUnit(unit))) {
    throw new Error(`Invalid unit in ${context}.unit`)
  }
  if (note !== undefined && typeof note !== "string") {
    throw new Error(`Expected string for ${context}.note`)
  }
  return {
    name,
    ...(quantity === undefined ? {} : { quantity }),
    ...(unit === undefined ? {} : { unit }),
    ...(note === undefined ? {} : { note }),
  }
}

const parseYield = (
  raw: unknown,
  context: string,
): { readonly count: number; readonly noun: string } | null => {
  if (raw === null || raw === undefined) return null
  if (!isRecord(raw) || typeof raw["count"] !== "number" || typeof raw["noun"] !== "string") {
    throw new Error(`Invalid yield in ${context}`)
  }
  return { count: raw["count"], noun: raw["noun"] }
}

const parseOptionalMinutes = (raw: unknown, field: string): number | null => {
  if (raw === undefined || raw === null) return null
  if (typeof raw !== "number") throw new Error(`Expected number|null for ${field}`)
  return raw
}

const parseRecipe = (raw: unknown, context: string): SeedRecipeSpec => {
  if (!isRecord(raw)) throw new Error(`Expected object for ${context}`)
  const title = expectString(raw["title"], `${context}.title`)
  const description = expectString(raw["description"], `${context}.description`)
  const rawTotalTime = raw["totalTime"]
  let totalTime: TotalTimeMinutes | null = null
  if (rawTotalTime !== null && rawTotalTime !== undefined) {
    if (typeof rawTotalTime !== "number" || !isTotalTime(rawTotalTime)) {
      throw new Error(`Invalid totalTime in ${context}`)
    }
    totalTime = rawTotalTime
  }
  const rawVisibility = raw["visibility"]
  let visibility: Visibility | undefined
  if (rawVisibility !== undefined && rawVisibility !== null) {
    if (typeof rawVisibility !== "string" || !isVisibility(rawVisibility)) {
      throw new Error(`Invalid visibility in ${context}`)
    }
    visibility = rawVisibility
  }
  const rawIngredients = raw["ingredients"]
  if (!Array.isArray(rawIngredients)) throw new Error(`Expected array for ${context}.ingredients`)

  return {
    title,
    description,
    yield: parseYield(raw["yield"], `${context}.yield`),
    totalTime,
    prepMinutes: parseOptionalMinutes(raw["prepMinutes"], `${context}.prepMinutes`),
    cookMinutes: parseOptionalMinutes(raw["cookMinutes"], `${context}.cookMinutes`),
    mealTypes: expectTypedArray(raw["mealTypes"], isMealType, `${context}.mealTypes`),
    cuisines: expectTypedArray(raw["cuisines"], isCuisine, `${context}.cuisines`),
    foodCategories: expectTypedArray(
      raw["foodCategories"],
      isFoodCategory,
      `${context}.foodCategories`,
    ),
    tags: expectStringArray(raw["tags"], `${context}.tags`),
    ...(visibility === undefined ? {} : { visibility }),
    ...(raw["groups"] === undefined
      ? {}
      : { groups: expectStringArray(raw["groups"], `${context}.groups`) }),
    ingredients: rawIngredients.map((item, idx) =>
      parseIngredient(item, `${context}.ingredients[${idx}]`),
    ),
    steps: expectStringArray(raw["steps"], `${context}.steps`),
  }
}

const parseRecipeList = (raw: unknown, owner: string): ReadonlyArray<SeedRecipeSpec> => {
  if (!Array.isArray(raw)) throw new Error(`Expected recipe array for ${owner}`)
  return raw.map((item, idx) => parseRecipe(item, `${owner}[${idx}]`))
}

export const parseSeedData = (raw: unknown): SeedDataFile => {
  if (!isRecord(raw)) throw new Error("Seed data must be a JSON object")
  return {
    aisha: parseRecipeList(raw["aisha"], "aisha"),
    bilal: parseRecipeList(raw["bilal"], "bilal"),
    sofia: parseRecipeList(raw["sofia"], "sofia"),
  }
}
