import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"

import { user } from "./auth-schema.ts"
import { recipe } from "./recipe-schema.ts"

/** Normalized curated Meal Types per Recipe, synced on every Recipe write. */
export const recipeMealType = sqliteTable(
  "recipe_meal_type",
  {
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipe.id, { onDelete: "cascade" }),
    mealType: text("meal_type").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.recipeId, table.mealType] }),
    index("recipe_meal_type_value_idx").on(table.mealType),
  ],
)

/** Normalized curated Cuisines per Recipe, synced on every Recipe write. */
export const recipeCuisine = sqliteTable(
  "recipe_cuisine",
  {
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipe.id, { onDelete: "cascade" }),
    cuisine: text("cuisine").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.recipeId, table.cuisine] }),
    index("recipe_cuisine_value_idx").on(table.cuisine),
  ],
)

/** Normalized curated Food Categories per Recipe, synced on every Recipe write. */
export const recipeFoodCategory = sqliteTable(
  "recipe_food_category",
  {
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipe.id, { onDelete: "cascade" }),
    foodCategory: text("food_category").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.recipeId, table.foodCategory] }),
    index("recipe_food_category_value_idx").on(table.foodCategory),
  ],
)

/** Normalized freeform Tags per Recipe, synced on every Recipe write. */
export const recipeTag = sqliteTable(
  "recipe_tag",
  {
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipe.id, { onDelete: "cascade" }),
    tag: text("tag").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.recipeId, table.tag] }),
    index("recipe_tag_value_idx").on(table.tag),
  ],
)

/** Per-Member ordered pinned Quick Filters, synced across devices. */
export const memberQuickFilter = sqliteTable(
  "member_quick_filter",
  {
    id: text("id").primaryKey(),
    memberId: text("member_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    facetGroup: text("facet_group").notNull(),
    value: text("value").notNull(),
    position: integer("position").notNull(),
  },
  (table) => [
    uniqueIndex("member_quick_filter_unique_idx").on(table.memberId, table.facetGroup, table.value),
    index("member_quick_filter_member_pos_idx").on(table.memberId, table.position),
  ],
)
