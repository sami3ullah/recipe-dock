import { z } from "zod";

export const FACET_GROUPS = ["time", "mealType", "cuisine", "foodCategory", "tag"] as const;
export type FacetGroup = (typeof FACET_GROUPS)[number];

export const TIME_THRESHOLDS = ["15", "30", "45", "60", "gt60"] as const;
export type TimeThreshold = (typeof TIME_THRESHOLDS)[number];

export interface TimeOption {
  value: TimeThreshold;
  label: string;
  shortLabel: string;
}

export const TIME_OPTIONS: readonly TimeOption[] = [
  { value: "15", label: "≤ 15 min", shortLabel: "≤ 15m" },
  { value: "30", label: "≤ 30 min", shortLabel: "≤ 30m" },
  { value: "45", label: "≤ 45 min", shortLabel: "≤ 45m" },
  { value: "60", label: "≤ 1 hr", shortLabel: "≤ 1h" },
  { value: "gt60", label: "> 1 hr", shortLabel: "> 1h" },
];

export const MEAL_TYPES = [
  "Breakfast",
  "Lunch",
  "Dinner",
  "Evening Snacks",
  "Desserts",
  "Drinks",
] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export const CUISINES = [
  "Pakistani",
  "Chinese",
  "Italian",
  "Turkish",
  "Arabic",
  "Middle Eastern",
  "Japanese",
  "Korean",
  "Mexican",
  "American",
  "British",
  "Fusion",
] as const;
export type Cuisine = (typeof CUISINES)[number];

export const FOOD_CATEGORIES = [
  "Starters",
  "Soups",
  "Salads",
  "Main Course",
  "Rice Dishes",
  "Pizza",
  "Pasta",
  "Snacks & Fast Food",
  "Burgers & Sandwiches",
  "Kebabs & BBQ",
  "Breads & Parathas",
  "Side Dishes",
  "Cakes & Bakery",
  "Sauces & Dips",
  "Baby & Toddler Food",
] as const;
export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

export const GROUP_LABELS: Record<FacetGroup, string> = {
  time: "Time Filter",
  mealType: "Meal Type",
  cuisine: "Cuisine",
  foodCategory: "Food Category",
  tag: "Tags",
};

export interface QuickFilterChip {
  id: string;
  group: FacetGroup;
  value: string;
  label: string;
}

export interface QuickFilterInput {
  group: FacetGroup;
  value: string;
}

export function chipId(group: FacetGroup, value: string): string {
  return `${group}:${value}`;
}

export function chipLabel(group: FacetGroup, value: string): string {
  if (group === "time") {
    return TIME_OPTIONS.find((t) => t.value === value)?.label ?? value;
  }
  return value;
}

export function makeChip(group: FacetGroup, value: string): QuickFilterChip {
  return {
    id: chipId(group, value),
    group,
    value,
    label: chipLabel(group, value),
  };
}

export const DEFAULT_QUICK_FILTERS: readonly QuickFilterChip[] = [
  makeChip("time", "15"),
  makeChip("time", "30"),
  makeChip("mealType", "Breakfast"),
  makeChip("mealType", "Lunch"),
  makeChip("mealType", "Dinner"),
  makeChip("mealType", "Desserts"),
];

export interface FilterState {
  search: string;
  time: TimeThreshold | null;
  mealType: MealType[];
  cuisine: Cuisine[];
  foodCategory: FoodCategory[];
  tag: string[];
}

export const EMPTY_FILTERS: FilterState = {
  search: "",
  time: null,
  mealType: [],
  cuisine: [],
  foodCategory: [],
  tag: [],
};

export type RecipeIconKind = "fridge" | "pot" | "bowl" | "cake";

export interface RecipeSummary {
  id: string;
  title: string;
  servings: string;
  prepMinutes: number | null;
  cookMinutes: number | null;
  totalMinutes: number | null;
  status: "Draft" | "Importing" | null;
  icon: RecipeIconKind;
  sharedBy: string | null;
  mealTypes: MealType[];
  cuisines: Cuisine[];
  foodCategories: FoodCategory[];
  tags: string[];
}

export interface AvailableFacetOptions {
  time: TimeThreshold[];
  mealType: MealType[];
  cuisine: Cuisine[];
  foodCategory: FoodCategory[];
  tag: string[];
}

export interface RecipesListResponse {
  items: RecipeSummary[];
  total: number;
  totalAccessible: number;
  page: number;
  pageSize: number;
  totalPages: number;
  availableOptions: AvailableFacetOptions;
  accessibleTags: string[];
}

export interface QuickFiltersResponse {
  items: QuickFilterChip[];
  customized: boolean;
}

export const quickFilterItemSchema = z
  .object({
    group: z.enum(FACET_GROUPS),
    value: z.string().trim().min(1).max(80),
  })
  .superRefine((item, ctx) => {
    if (item.group === "time" && !isTimeThreshold(item.value)) {
      ctx.addIssue({
        code: "custom",
        path: ["value"],
        message: `Invalid time threshold: ${item.value}`,
      });
    } else if (
      item.group === "mealType" &&
      !(MEAL_TYPES as readonly string[]).includes(item.value)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["value"],
        message: `Invalid meal type: ${item.value}`,
      });
    } else if (item.group === "cuisine" && !(CUISINES as readonly string[]).includes(item.value)) {
      ctx.addIssue({
        code: "custom",
        path: ["value"],
        message: `Invalid cuisine: ${item.value}`,
      });
    } else if (
      item.group === "foodCategory" &&
      !(FOOD_CATEGORIES as readonly string[]).includes(item.value)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["value"],
        message: `Invalid food category: ${item.value}`,
      });
    }
  });

export const updateQuickFiltersSchema = z.object({
  items: z.array(quickFilterItemSchema).max(50),
});

export function isTimeThreshold(value: string): value is TimeThreshold {
  return (TIME_THRESHOLDS as readonly string[]).includes(value);
}

export function slugifyFacetValue(value: string): string {
  return value
    .toLowerCase()
    .replaceAll("&", " ")
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "");
}

function buildCanonicalLookup<T extends string>(values: readonly T[]): Map<string, T> {
  const map = new Map<string, T>();
  for (const val of values) {
    map.set(val.toLowerCase(), val);
    map.set(slugifyFacetValue(val), val);
  }
  return map;
}

const MEAL_TYPE_LOOKUP = buildCanonicalLookup(MEAL_TYPES);
const CUISINE_LOOKUP = buildCanonicalLookup(CUISINES);
const FOOD_CATEGORY_LOOKUP = buildCanonicalLookup(FOOD_CATEGORIES);

function readParamValues(params: URLSearchParams, key: string): string[] {
  const result: string[] = [];
  for (const raw of params.getAll(key)) {
    for (const part of raw.split(",")) {
      const trimmed = part.trim();
      if (trimmed) result.push(trimmed);
    }
  }
  return result;
}

function normalizeCuratedValues<T extends string>(
  rawValues: string[],
  lookup: Map<string, T>,
): T[] {
  const seen = new Set<T>();
  const out: T[] = [];
  for (const raw of rawValues) {
    const match = lookup.get(raw.toLowerCase()) ?? lookup.get(slugifyFacetValue(raw));
    if (match && !seen.has(match)) {
      seen.add(match);
      out.push(match);
    }
  }
  return out;
}

function dedupeStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    if (!seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  }
  return out;
}

export function parseFiltersFromSearchParams(input: string | URLSearchParams): FilterState {
  const params = typeof input === "string" ? new URLSearchParams(input) : input;

  const search = (params.get("q") ?? "").trim();
  const rawTime = (params.get("maxTime") ?? params.get("time") ?? "").trim();
  const time = isTimeThreshold(rawTime) ? rawTime : null;

  const mealType = normalizeCuratedValues(readParamValues(params, "mealType"), MEAL_TYPE_LOOKUP);
  const cuisine = normalizeCuratedValues(readParamValues(params, "cuisine"), CUISINE_LOOKUP);
  const foodCategory = normalizeCuratedValues(
    readParamValues(params, "foodCategory"),
    FOOD_CATEGORY_LOOKUP,
  );
  const tag = dedupeStrings(readParamValues(params, "tag"));

  return { search, time, mealType, cuisine, foodCategory, tag };
}

export function serializeFiltersToSearchParams(filters: FilterState): URLSearchParams {
  const params = new URLSearchParams();
  const q = filters.search.trim();
  if (q) params.set("q", q);
  if (filters.time) params.set("maxTime", filters.time);
  for (const m of filters.mealType) params.append("mealType", slugifyFacetValue(m));
  for (const c of filters.cuisine) params.append("cuisine", slugifyFacetValue(c));
  for (const f of filters.foodCategory) params.append("foodCategory", slugifyFacetValue(f));
  for (const t of filters.tag) {
    const trimmed = t.trim();
    if (trimmed) params.append("tag", trimmed);
  }
  return params;
}

export function getTotalTime(recipe: {
  prepMinutes?: number | null;
  cookMinutes?: number | null;
}): number | null {
  const hasPrep = typeof recipe.prepMinutes === "number";
  const hasCook = typeof recipe.cookMinutes === "number";
  if (!hasPrep && !hasCook) return null;
  return (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0);
}

export function formatTotalTime(totalMinutes: number | null): string {
  if (totalMinutes === null) return "Time not set";
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins === 0 ? `${hrs} hr` : `${hrs} hr ${mins} min`;
}

export function matchesTimeThreshold(
  totalMinutes: number | null,
  threshold: TimeThreshold,
): boolean {
  if (totalMinutes === null) return false;
  switch (threshold) {
    case "15":
      return totalMinutes <= 15;
    case "30":
      return totalMinutes <= 30;
    case "45":
      return totalMinutes <= 45;
    case "60":
      return totalMinutes <= 60;
    case "gt60":
      return totalMinutes > 60;
  }
}

export function isFilterActive(filters: FilterState, group: FacetGroup, value: string): boolean {
  switch (group) {
    case "time":
      return filters.time === value;
    case "mealType":
      return (filters.mealType as string[]).includes(value);
    case "cuisine":
      return (filters.cuisine as string[]).includes(value);
    case "foodCategory":
      return (filters.foodCategory as string[]).includes(value);
    case "tag":
      return filters.tag.includes(value);
  }
}

export function toggleFilter(filters: FilterState, group: FacetGroup, value: string): FilterState {
  switch (group) {
    case "time": {
      if (!isTimeThreshold(value)) return filters;
      return { ...filters, time: filters.time === value ? null : value };
    }
    case "mealType": {
      if (!(MEAL_TYPES as readonly string[]).includes(value)) return filters;
      const typed = value as MealType;
      const next = filters.mealType.includes(typed)
        ? filters.mealType.filter((v) => v !== typed)
        : [...filters.mealType, typed];
      return { ...filters, mealType: next };
    }
    case "cuisine": {
      if (!(CUISINES as readonly string[]).includes(value)) return filters;
      const typed = value as Cuisine;
      const next = filters.cuisine.includes(typed)
        ? filters.cuisine.filter((v) => v !== typed)
        : [...filters.cuisine, typed];
      return { ...filters, cuisine: next };
    }
    case "foodCategory": {
      if (!(FOOD_CATEGORIES as readonly string[]).includes(value)) return filters;
      const typed = value as FoodCategory;
      const next = filters.foodCategory.includes(typed)
        ? filters.foodCategory.filter((v) => v !== typed)
        : [...filters.foodCategory, typed];
      return { ...filters, foodCategory: next };
    }
    case "tag": {
      const next = filters.tag.includes(value)
        ? filters.tag.filter((v) => v !== value)
        : [...filters.tag, value];
      return { ...filters, tag: next };
    }
  }
}

export function getActiveFilterChips(filters: FilterState): QuickFilterChip[] {
  const list: QuickFilterChip[] = [];
  if (filters.time) list.push(makeChip("time", filters.time));
  for (const v of filters.mealType) list.push(makeChip("mealType", v));
  for (const v of filters.cuisine) list.push(makeChip("cuisine", v));
  for (const v of filters.foodCategory) list.push(makeChip("foodCategory", v));
  for (const v of filters.tag) list.push(makeChip("tag", v));
  return list;
}

export function countActiveFilters(filters: FilterState): number {
  return (
    (filters.time ? 1 : 0) +
    filters.mealType.length +
    filters.cuisine.length +
    filters.foodCategory.length +
    filters.tag.length
  );
}

export function countGroupActive(filters: FilterState, group: FacetGroup): number {
  if (group === "time") return filters.time ? 1 : 0;
  return filters[group].length;
}
