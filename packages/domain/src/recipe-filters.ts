/**
 * Quick Filter chips and pure filter state helpers.
 * Effect-free so the browser can import directly without the Effect runtime.
 */
import {
  CUISINES,
  FACET_GROUPS,
  FOOD_CATEGORIES,
  GROUP_LABELS,
  MEAL_TYPES,
  TIME_OPTIONS,
  TIME_THRESHOLDS,
  type Cuisine,
  type FacetGroup,
  type FoodCategory,
  type MealType,
  type TimeOption,
  type TimeThreshold,
} from "./filter-vocabularies.ts"

export {
  CUISINES,
  FACET_GROUPS,
  FOOD_CATEGORIES,
  GROUP_LABELS,
  MEAL_TYPES,
  TIME_OPTIONS,
  TIME_THRESHOLDS,
  type Cuisine,
  type FacetGroup,
  type FoodCategory,
  type MealType,
  type TimeOption,
  type TimeThreshold,
}

export interface QuickFilterChip {
  readonly id: string
  readonly group: FacetGroup
  readonly value: string
  readonly label: string
}

export interface QuickFilterInput {
  readonly group: FacetGroup
  readonly value: string
}

export interface FilterState {
  readonly search: string
  readonly time: TimeThreshold | null
  readonly mealType: ReadonlyArray<MealType>
  readonly cuisine: ReadonlyArray<Cuisine>
  readonly foodCategory: ReadonlyArray<FoodCategory>
  readonly tag: ReadonlyArray<string>
}

export const EMPTY_FILTERS: FilterState = {
  search: "",
  time: null,
  mealType: [],
  cuisine: [],
  foodCategory: [],
  tag: [],
}

export interface AvailableFacetOptions {
  readonly time: ReadonlyArray<TimeThreshold>
  readonly mealType: ReadonlyArray<MealType>
  readonly cuisine: ReadonlyArray<Cuisine>
  readonly foodCategory: ReadonlyArray<FoodCategory>
  readonly tag: ReadonlyArray<string>
}

export const EMPTY_AVAILABLE_OPTIONS: AvailableFacetOptions = {
  time: [],
  mealType: [],
  cuisine: [],
  foodCategory: [],
  tag: [],
}

export function isFacetGroup(value: string): value is FacetGroup {
  return (FACET_GROUPS as readonly string[]).includes(value)
}

export function isTimeThreshold(value: string): value is TimeThreshold {
  return (TIME_THRESHOLDS as readonly string[]).includes(value)
}

export function isMealType(value: string): value is MealType {
  return (MEAL_TYPES as readonly string[]).includes(value)
}

export function isCuisine(value: string): value is Cuisine {
  return (CUISINES as readonly string[]).includes(value)
}

export function isFoodCategory(value: string): value is FoodCategory {
  return (FOOD_CATEGORIES as readonly string[]).includes(value)
}

export function isValidQuickFilter(item: {
  readonly group: FacetGroup
  readonly value: string
}): boolean {
  if (item.group === "time") return isTimeThreshold(item.value)
  if (item.group === "mealType") return isMealType(item.value)
  if (item.group === "cuisine") return isCuisine(item.value)
  if (item.group === "foodCategory") return isFoodCategory(item.value)
  return item.value.trim().length > 0 && item.value.trim().length <= 80
}

export function chipId(group: FacetGroup, value: string): string {
  return `${group}:${value}`
}

export function chipLabel(group: FacetGroup, value: string): string {
  if (group === "time") {
    return TIME_OPTIONS.find((t) => t.value === value)?.label ?? value
  }
  return value
}

export function makeChip(group: FacetGroup, value: string): QuickFilterChip {
  return {
    id: chipId(group, value),
    group,
    value,
    label: chipLabel(group, value),
  }
}

export const DEFAULT_QUICK_FILTERS: readonly QuickFilterChip[] = [
  makeChip("time", "15"),
  makeChip("time", "30"),
  makeChip("mealType", "Breakfast"),
  makeChip("mealType", "Lunch"),
  makeChip("mealType", "Dinner"),
  makeChip("mealType", "Desserts"),
]

/**
 * Computes Total Time in minutes: `prepMinutes + cookMinutes` when either is
 * set, otherwise falls back to `totalTime` (the preset minutes column).
 */
export function getTotalTime(recipe: {
  readonly prepMinutes?: number | null
  readonly cookMinutes?: number | null
  readonly totalTime?: number | null
}): number | null {
  const hasPrep = typeof recipe.prepMinutes === "number"
  const hasCook = typeof recipe.cookMinutes === "number"
  if (hasPrep || hasCook) {
    return (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0)
  }
  return typeof recipe.totalTime === "number" ? recipe.totalTime : null
}

const TIME_MATCHERS: Record<TimeThreshold, (minutes: number) => boolean> = {
  "15": (m) => m <= 15,
  "30": (m) => m <= 30,
  "45": (m) => m <= 45,
  "60": (m) => m <= 60,
  gt60: (m) => m > 60,
}

export function matchesTimeThreshold(
  totalMinutes: number | null,
  threshold: TimeThreshold,
): boolean {
  if (totalMinutes === null) return false
  return TIME_MATCHERS[threshold](totalMinutes)
}

export function isFilterActive(filters: FilterState, group: FacetGroup, value: string): boolean {
  if (group === "time") return filters.time === value
  if (group === "mealType") return (filters.mealType as readonly string[]).includes(value)
  if (group === "cuisine") return (filters.cuisine as readonly string[]).includes(value)
  if (group === "foodCategory") return (filters.foodCategory as readonly string[]).includes(value)
  return filters.tag.includes(value)
}

export function toggleFilter(filters: FilterState, group: FacetGroup, value: string): FilterState {
  if (group === "time") {
    if (!isTimeThreshold(value)) return filters
    return { ...filters, time: filters.time === value ? null : value }
  }
  if (group === "mealType") {
    if (!isMealType(value)) return filters
    const next = filters.mealType.includes(value)
      ? filters.mealType.filter((v) => v !== value)
      : [...filters.mealType, value]
    return { ...filters, mealType: next }
  }
  if (group === "cuisine") {
    if (!isCuisine(value)) return filters
    const next = filters.cuisine.includes(value)
      ? filters.cuisine.filter((v) => v !== value)
      : [...filters.cuisine, value]
    return { ...filters, cuisine: next }
  }
  if (group === "foodCategory") {
    if (!isFoodCategory(value)) return filters
    const next = filters.foodCategory.includes(value)
      ? filters.foodCategory.filter((v) => v !== value)
      : [...filters.foodCategory, value]
    return { ...filters, foodCategory: next }
  }
  const next = filters.tag.includes(value)
    ? filters.tag.filter((v) => v !== value)
    : [...filters.tag, value]
  return { ...filters, tag: next }
}

export function getActiveFilterChips(filters: FilterState): QuickFilterChip[] {
  const list: QuickFilterChip[] = []
  if (filters.time) list.push(makeChip("time", filters.time))
  for (const v of filters.mealType) list.push(makeChip("mealType", v))
  for (const v of filters.cuisine) list.push(makeChip("cuisine", v))
  for (const v of filters.foodCategory) list.push(makeChip("foodCategory", v))
  for (const v of filters.tag) list.push(makeChip("tag", v))
  return list
}

export function countActiveFilters(filters: FilterState): number {
  return (
    (filters.time ? 1 : 0) +
    filters.mealType.length +
    filters.cuisine.length +
    filters.foodCategory.length +
    filters.tag.length
  )
}

export function countGroupActive(filters: FilterState, group: FacetGroup): number {
  if (group === "time") return filters.time ? 1 : 0
  return filters[group].length
}
