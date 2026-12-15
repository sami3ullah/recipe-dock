/**
 * Curated structured facet vocabularies and Time Filter thresholds.
 * Effect-free so the browser can import directly without the Effect runtime.
 */

export const FACET_GROUPS = ["time", "mealType", "cuisine", "foodCategory", "tag"] as const
export type FacetGroup = (typeof FACET_GROUPS)[number]

export const TIME_THRESHOLDS = ["15", "30", "45", "60", "gt60"] as const
export type TimeThreshold = (typeof TIME_THRESHOLDS)[number]

export interface TimeOption {
  readonly value: TimeThreshold
  readonly label: string
  readonly shortLabel: string
}

export const TIME_OPTIONS: readonly TimeOption[] = [
  { value: "15", label: "≤ 15 min", shortLabel: "≤ 15m" },
  { value: "30", label: "≤ 30 min", shortLabel: "≤ 30m" },
  { value: "45", label: "≤ 45 min", shortLabel: "≤ 45m" },
  { value: "60", label: "≤ 1 hr", shortLabel: "≤ 1h" },
  { value: "gt60", label: "> 1 hr", shortLabel: "> 1h" },
]

export const MEAL_TYPES = [
  "Breakfast",
  "Lunch",
  "Dinner",
  "Evening Snacks",
  "Desserts",
  "Drinks",
] as const
export type MealType = (typeof MEAL_TYPES)[number]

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
] as const
export type Cuisine = (typeof CUISINES)[number]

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
] as const
export type FoodCategory = (typeof FOOD_CATEGORIES)[number]

export const GROUP_LABELS: Record<FacetGroup, string> = {
  time: "Time Filter",
  mealType: "Meal Type",
  cuisine: "Cuisine",
  foodCategory: "Food Category",
  tag: "Tags",
}
