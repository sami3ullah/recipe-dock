import { sql } from "drizzle-orm";
import {
  check,
  index,
  int,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { randomUUID } from "node:crypto";

export const usersTable = sqliteTable(
  "users",
  {
    id: text("id", { length: 36 })
      .primaryKey()
      .$default(() => randomUUID()),
    email: text().unique().notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    dateOfBirth: text("date_of_birth").notNull(),
    passwordHash: text("password_hash").notNull(),
    quickFiltersCustomized: int("quick_filters_customized", { mode: "boolean" })
      .notNull()
      .default(false),
    createdAt: int("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: int("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`)
      .$onUpdate(() => new Date()),
  },
  (t) => [check("users_dob_valid", sql`date(${t.dateOfBirth}) IS ${t.dateOfBirth}`)],
);

export const sessionsTable = sqliteTable(
  "sessions",
  {
    id: text().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    expiresAt: int("expires_at", { mode: "timestamp" }).notNull(),
    createdAt: int("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const recipesTable = sqliteTable(
  "recipes",
  {
    id: text("id", { length: 36 })
      .primaryKey()
      .$default(() => randomUUID()),
    ownerId: text("owner_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    servings: text("servings").notNull().default("2 people"),
    prepMinutes: int("prep_minutes"),
    cookMinutes: int("cook_minutes"),
    status: text("status"),
    icon: text("icon").notNull().default("pot"),
    createdAt: int("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: int("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`)
      .$onUpdate(() => new Date()),
  },
  (t) => [index("recipes_owner_id_idx").on(t.ownerId)],
);

export const recipeSharesTable = sqliteTable(
  "recipe_shares",
  {
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipesTable.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("viewer"),
    createdAt: int("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    primaryKey({ columns: [t.recipeId, t.userId] }),
    index("recipe_shares_user_id_idx").on(t.userId),
  ],
);

export const recipeFoodCategoriesTable = sqliteTable(
  "recipe_food_categories",
  {
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipesTable.id, { onDelete: "cascade" }),
    foodCategory: text("food_category").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.recipeId, t.foodCategory] }),
    index("recipe_food_categories_val_idx").on(t.foodCategory),
  ],
);

export const recipeCuisinesTable = sqliteTable(
  "recipe_cuisines",
  {
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipesTable.id, { onDelete: "cascade" }),
    cuisine: text("cuisine").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.recipeId, t.cuisine] }),
    index("recipe_cuisines_val_idx").on(t.cuisine),
  ],
);

export const recipeMealTypesTable = sqliteTable(
  "recipe_meal_types",
  {
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipesTable.id, { onDelete: "cascade" }),
    mealType: text("meal_type").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.recipeId, t.mealType] }),
    index("recipe_meal_types_val_idx").on(t.mealType),
  ],
);

export const recipeTagsTable = sqliteTable(
  "recipe_tags",
  {
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipesTable.id, { onDelete: "cascade" }),
    tag: text("tag").notNull(),
  },
  (t) => [primaryKey({ columns: [t.recipeId, t.tag] }), index("recipe_tags_val_idx").on(t.tag)],
);

export const userQuickFiltersTable = sqliteTable(
  "user_quick_filters",
  {
    id: text("id", { length: 36 })
      .primaryKey()
      .$default(() => randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    facetGroup: text("facet_group").notNull(),
    value: text("value").notNull(),
    position: int("position").notNull(),
    createdAt: int("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    uniqueIndex("user_quick_filters_unique_idx").on(t.userId, t.facetGroup, t.value),
    index("user_quick_filters_order_idx").on(t.userId, t.position),
  ],
);
