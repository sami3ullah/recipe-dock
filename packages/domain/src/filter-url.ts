/**
 * URL query parameter codec for structured recipe filters.
 * Effect-free so both browser and server can share exact URL semantics.
 */
import {
  CUISINES,
  FOOD_CATEGORIES,
  isTimeThreshold,
  MEAL_TYPES,
  type FilterState,
} from "./recipe-filters.ts"

export function slugifyFacetValue(value: string): string {
  return value
    .toLowerCase()
    .replaceAll("&", " ")
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "")
}

function buildCanonicalLookup<T extends string>(values: readonly T[]): Map<string, T> {
  const map = new Map<string, T>()
  for (const val of values) {
    map.set(val.toLowerCase(), val)
    map.set(slugifyFacetValue(val), val)
  }
  return map
}

const MEAL_TYPE_LOOKUP = buildCanonicalLookup(MEAL_TYPES)
const CUISINE_LOOKUP = buildCanonicalLookup(CUISINES)
const FOOD_CATEGORY_LOOKUP = buildCanonicalLookup(FOOD_CATEGORIES)

function readParamValues(params: URLSearchParams, key: string): string[] {
  const result: string[] = []
  for (const raw of params.getAll(key)) {
    for (const part of raw.split(",")) {
      const trimmed = part.trim()
      if (trimmed) result.push(trimmed)
    }
  }
  return result
}

function normalizeCuratedValues<T extends string>(
  rawValues: string[],
  lookup: Map<string, T>,
): T[] {
  const seen = new Set<T>()
  const out: T[] = []
  for (const raw of rawValues) {
    const match = lookup.get(raw.toLowerCase()) ?? lookup.get(slugifyFacetValue(raw))
    if (match && !seen.has(match)) {
      seen.add(match)
      out.push(match)
    }
  }
  return out
}

function dedupeStrings(values: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const v of values) {
    if (!seen.has(v)) {
      seen.add(v)
      out.push(v)
    }
  }
  return out
}

export function parseFiltersFromSearchParams(input: string | URLSearchParams): FilterState {
  const params = typeof input === "string" ? new URLSearchParams(input) : input

  const search = (params.get("q") ?? "").trim()
  const rawTime = (params.get("maxTime") ?? params.get("time") ?? "").trim()
  const time = isTimeThreshold(rawTime) ? rawTime : null

  const mealType = normalizeCuratedValues(readParamValues(params, "mealType"), MEAL_TYPE_LOOKUP)
  const cuisine = normalizeCuratedValues(readParamValues(params, "cuisine"), CUISINE_LOOKUP)
  const foodCategory = normalizeCuratedValues(
    readParamValues(params, "foodCategory"),
    FOOD_CATEGORY_LOOKUP,
  )
  const tag = dedupeStrings(readParamValues(params, "tag"))

  return { search, time, mealType, cuisine, foodCategory, tag }
}

export function serializeFiltersToSearchParams(filters: FilterState): URLSearchParams {
  const params = new URLSearchParams()
  const q = filters.search.trim()
  if (q) params.set("q", q)
  if (filters.time) params.set("maxTime", filters.time)
  for (const m of filters.mealType) params.append("mealType", slugifyFacetValue(m))
  for (const c of filters.cuisine) params.append("cuisine", slugifyFacetValue(c))
  for (const f of filters.foodCategory) params.append("foodCategory", slugifyFacetValue(f))
  for (const t of filters.tag) {
    const trimmed = t.trim()
    if (trimmed) params.append("tag", trimmed)
  }
  return params
}
