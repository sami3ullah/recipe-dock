import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core"

import { user } from "./auth-schema.ts"

/**
 * One row per Recipe. Scalars the lists, filters and search need are
 * columns; the ordered parts (Ingredient Sections, Ingredients, Steps with
 * their Tips, Recipe Tips, Tags) are
 * JSON written whole with the row, so every save is one guarded UPDATE. The
 * JSON is decoded with the domain's `effect/Schema` in the adapter, never
 * trusted as typed.
 */
export const recipe = sqliteTable(
  "recipe",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull(),
    yieldCount: integer("yield_count"),
    yieldNoun: text("yield_noun"),
    totalTimeMinutes: integer("total_time_minutes"),
    prepMinutes: integer("prep_minutes"),
    cookMinutes: integer("cook_minutes"),
    ingredientSections: text("ingredient_sections", { mode: "json" }).notNull(),
    ingredients: text("ingredients", { mode: "json" }).notNull(),
    steps: text("steps", { mode: "json" }).notNull(),
    /** Recipe Tips (Step Tips live inside `steps`). */
    tips: text("tips", { mode: "json" }).notNull().default([]),
    mealTypes: text("meal_types", { mode: "json" }).notNull().default([]),
    cuisines: text("cuisines", { mode: "json" }).notNull().default([]),
    foodCategories: text("food_categories", { mode: "json" }).notNull().default([]),
    tags: text("tags", { mode: "json" }).notNull().default([]),
    coverPhotoId: text("cover_photo_id"),
    state: text("state").notNull(),
    visibility: text("visibility"),
    /** The Groups it is shared to, as a JSON array; `group_recipe` indexes it. */
    groupIds: text("group_ids", { mode: "json" }).notNull().default([]),
    version: integer("version").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    firstPublishedAt: integer("first_published_at"),
    firstPublicAt: integer("first_public_at"),
    lastPublishedAt: integer("last_published_at"),
    /** Set while the Recipe is in Recently deleted; the daily cleanup purges it 30 days on. */
    deletedAt: integer("deleted_at"),
    /** Set while a Moderator has hidden this Recipe; survives every other transition. */
    moderatorHiddenAt: integer("moderator_hidden_at"),
    moderatorHideReason: text("moderator_hide_reason"),
    /** Originating Original (photos or text) when imported. */
    originalId: text("original_id"),
    /** Originating Import id when imported. */
    importId: text("import_id"),
    /** Open uncertain/guessed spots from Import that haven't been checked yet. */
    markedSpots: text("marked_spots", { mode: "json" }).notNull().default([]),
    /** Set when the owner confirms an imported Draft matches their Original (Publish Check 8). */
    checkedAgainstOriginalAt: integer("checked_against_original_at"),
  },
  (table) => [
    index("recipe_owner_updated_idx").on(table.ownerId, table.updatedAt, table.id),
    index("recipe_owner_published_idx").on(table.ownerId, table.lastPublishedAt),
    index("recipe_deleted_idx").on(table.deletedAt),
    index("recipe_original_idx").on(table.originalId),
    index("recipe_public_feed_idx").on(
      table.state,
      table.visibility,
      table.deletedAt,
      table.firstPublicAt,
      table.id,
    ),
  ],
)
