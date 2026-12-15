import {
  CUISINES,
  FOOD_CATEGORIES,
  MEAL_TYPES,
  TIME_THRESHOLDS,
  getTotalTime,
  type AvailableFacetOptions,
  type Cuisine,
  type FacetGroup,
  type FilterState,
  type FoodCategory,
  type MealType,
  type RecipeIconKind,
  type RecipeSummary,
  type RecipesListResponse,
  type TimeThreshold,
} from "@dish-book/shared";
import { and, count, desc, eq, exists, inArray, isNotNull, or, sql, type SQL } from "drizzle-orm";
import type { Database } from "../db/db.js";
import {
  recipeCuisinesTable,
  recipeFoodCategoriesTable,
  recipeMealTypesTable,
  recipeSharesTable,
  recipesTable,
  recipeTagsTable,
  usersTable,
} from "../db/schema.js";

function escapeLike(input: string): string {
  return input.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}

function buildAccessibleCondition(database: Database, userId: string): SQL {
  return or(
    eq(recipesTable.ownerId, userId),
    exists(
      database
        .select({ one: sql`1` })
        .from(recipeSharesTable)
        .where(
          and(
            eq(recipeSharesTable.recipeId, recipesTable.id),
            eq(recipeSharesTable.userId, userId),
          ),
        ),
    ),
  )!;
}

function buildTimeCondition(threshold: TimeThreshold): SQL {
  const hasTime = or(isNotNull(recipesTable.prepMinutes), isNotNull(recipesTable.cookMinutes))!;
  const totalExpr = sql`COALESCE(${recipesTable.prepMinutes}, 0) + COALESCE(${recipesTable.cookMinutes}, 0)`;

  switch (threshold) {
    case "15":
      return and(hasTime, sql`${totalExpr} <= 15`)!;
    case "30":
      return and(hasTime, sql`${totalExpr} <= 30`)!;
    case "45":
      return and(hasTime, sql`${totalExpr} <= 45`)!;
    case "60":
      return and(hasTime, sql`${totalExpr} <= 60`)!;
    case "gt60":
      return and(hasTime, sql`${totalExpr} > 60`)!;
  }
}

function buildSearchCondition(database: Database, search: string): SQL | undefined {
  const q = search.trim().toLowerCase();
  if (!q) return undefined;
  const pattern = `%${escapeLike(q)}%`;

  return or(
    sql`LOWER(${recipesTable.title}) LIKE ${pattern} ESCAPE '\\'`,
    exists(
      database
        .select({ one: sql`1` })
        .from(recipeCuisinesTable)
        .where(
          and(
            eq(recipeCuisinesTable.recipeId, recipesTable.id),
            sql`LOWER(${recipeCuisinesTable.cuisine}) LIKE ${pattern} ESCAPE '\\'`,
          ),
        ),
    ),
    exists(
      database
        .select({ one: sql`1` })
        .from(recipeMealTypesTable)
        .where(
          and(
            eq(recipeMealTypesTable.recipeId, recipesTable.id),
            sql`LOWER(${recipeMealTypesTable.mealType}) LIKE ${pattern} ESCAPE '\\'`,
          ),
        ),
    ),
    exists(
      database
        .select({ one: sql`1` })
        .from(recipeFoodCategoriesTable)
        .where(
          and(
            eq(recipeFoodCategoriesTable.recipeId, recipesTable.id),
            sql`LOWER(${recipeFoodCategoriesTable.foodCategory}) LIKE ${pattern} ESCAPE '\\'`,
          ),
        ),
    ),
    exists(
      database
        .select({ one: sql`1` })
        .from(recipeTagsTable)
        .where(
          and(
            eq(recipeTagsTable.recipeId, recipesTable.id),
            sql`LOWER(${recipeTagsTable.tag}) LIKE ${pattern} ESCAPE '\\'`,
          ),
        ),
    ),
  );
}

function buildFilterWhere(
  database: Database,
  userId: string,
  filters: FilterState,
  ignoreGroup?: FacetGroup,
): SQL {
  const conditions: SQL[] = [buildAccessibleCondition(database, userId)];

  const searchCond = buildSearchCondition(database, filters.search);
  if (searchCond) conditions.push(searchCond);

  if (ignoreGroup !== "time" && filters.time) {
    conditions.push(buildTimeCondition(filters.time));
  }

  if (ignoreGroup !== "mealType" && filters.mealType.length > 0) {
    conditions.push(
      exists(
        database
          .select({ one: sql`1` })
          .from(recipeMealTypesTable)
          .where(
            and(
              eq(recipeMealTypesTable.recipeId, recipesTable.id),
              inArray(recipeMealTypesTable.mealType, filters.mealType),
            ),
          ),
      ),
    );
  }

  if (ignoreGroup !== "cuisine" && filters.cuisine.length > 0) {
    conditions.push(
      exists(
        database
          .select({ one: sql`1` })
          .from(recipeCuisinesTable)
          .where(
            and(
              eq(recipeCuisinesTable.recipeId, recipesTable.id),
              inArray(recipeCuisinesTable.cuisine, filters.cuisine),
            ),
          ),
      ),
    );
  }

  if (ignoreGroup !== "foodCategory" && filters.foodCategory.length > 0) {
    conditions.push(
      exists(
        database
          .select({ one: sql`1` })
          .from(recipeFoodCategoriesTable)
          .where(
            and(
              eq(recipeFoodCategoriesTable.recipeId, recipesTable.id),
              inArray(recipeFoodCategoriesTable.foodCategory, filters.foodCategory),
            ),
          ),
      ),
    );
  }

  if (ignoreGroup !== "tag" && filters.tag.length > 0) {
    conditions.push(
      exists(
        database
          .select({ one: sql`1` })
          .from(recipeTagsTable)
          .where(
            and(
              eq(recipeTagsTable.recipeId, recipesTable.id),
              inArray(recipeTagsTable.tag, filters.tag),
            ),
          ),
      ),
    );
  }

  return and(...conditions)!;
}

function normalizeIcon(raw: string): RecipeIconKind {
  if (raw === "fridge" || raw === "pot" || raw === "bowl" || raw === "cake") return raw;
  return "pot";
}

function normalizeStatus(raw: string | null): "Draft" | "Importing" | null {
  if (raw === "Draft" || raw === "Importing") return raw;
  return null;
}

export async function listAccessibleRecipes(
  database: Database,
  userId: string,
  filters: FilterState,
  pagination: { page: number; pageSize: number },
): Promise<RecipesListResponse> {
  const { page, pageSize } = pagination;
  const offset = (page - 1) * pageSize;

  const accessibleWhere = buildAccessibleCondition(database, userId);
  const filteredWhere = buildFilterWhere(database, userId, filters);

  const [[totalAccessibleRow], [totalRow], pageRows] = await Promise.all([
    database.select({ total: count() }).from(recipesTable).where(accessibleWhere),
    database.select({ total: count() }).from(recipesTable).where(filteredWhere),
    database
      .select({
        id: recipesTable.id,
        ownerId: recipesTable.ownerId,
        ownerFirstName: usersTable.firstName,
        title: recipesTable.title,
        servings: recipesTable.servings,
        prepMinutes: recipesTable.prepMinutes,
        cookMinutes: recipesTable.cookMinutes,
        status: recipesTable.status,
        icon: recipesTable.icon,
      })
      .from(recipesTable)
      .innerJoin(usersTable, eq(recipesTable.ownerId, usersTable.id))
      .where(filteredWhere)
      .orderBy(desc(recipesTable.createdAt), recipesTable.title)
      .limit(pageSize)
      .offset(offset),
  ]);

  const totalAccessible = totalAccessibleRow?.total ?? 0;
  const total = totalRow?.total ?? 0;
  const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);

  const pageIds = pageRows.map((r) => r.id);

  const [mealTypeRows, cuisineRows, foodCategoryRows, tagRows] =
    pageIds.length > 0
      ? await Promise.all([
          database
            .select()
            .from(recipeMealTypesTable)
            .where(inArray(recipeMealTypesTable.recipeId, pageIds)),
          database
            .select()
            .from(recipeCuisinesTable)
            .where(inArray(recipeCuisinesTable.recipeId, pageIds)),
          database
            .select()
            .from(recipeFoodCategoriesTable)
            .where(inArray(recipeFoodCategoriesTable.recipeId, pageIds)),
          database.select().from(recipeTagsTable).where(inArray(recipeTagsTable.recipeId, pageIds)),
        ])
      : [[], [], [], []];

  const mealTypesByRecipe = new Map<string, MealType[]>();
  for (const row of mealTypeRows) {
    if ((MEAL_TYPES as readonly string[]).includes(row.mealType)) {
      const list = mealTypesByRecipe.get(row.recipeId) ?? [];
      list.push(row.mealType as MealType);
      mealTypesByRecipe.set(row.recipeId, list);
    }
  }

  const cuisinesByRecipe = new Map<string, Cuisine[]>();
  for (const row of cuisineRows) {
    if ((CUISINES as readonly string[]).includes(row.cuisine)) {
      const list = cuisinesByRecipe.get(row.recipeId) ?? [];
      list.push(row.cuisine as Cuisine);
      cuisinesByRecipe.set(row.recipeId, list);
    }
  }

  const foodCategoriesByRecipe = new Map<string, FoodCategory[]>();
  for (const row of foodCategoryRows) {
    if ((FOOD_CATEGORIES as readonly string[]).includes(row.foodCategory)) {
      const list = foodCategoriesByRecipe.get(row.recipeId) ?? [];
      list.push(row.foodCategory as FoodCategory);
      foodCategoriesByRecipe.set(row.recipeId, list);
    }
  }

  const tagsByRecipe = new Map<string, string[]>();
  for (const row of tagRows) {
    const list = tagsByRecipe.get(row.recipeId) ?? [];
    list.push(row.tag);
    tagsByRecipe.set(row.recipeId, list);
  }

  const items: RecipeSummary[] = pageRows.map((row) => ({
    id: row.id,
    title: row.title,
    servings: row.servings,
    prepMinutes: row.prepMinutes,
    cookMinutes: row.cookMinutes,
    totalMinutes: getTotalTime(row),
    status: normalizeStatus(row.status),
    icon: normalizeIcon(row.icon),
    sharedBy: row.ownerId === userId ? null : row.ownerFirstName,
    mealTypes: mealTypesByRecipe.get(row.id) ?? [],
    cuisines: cuisinesByRecipe.get(row.id) ?? [],
    foodCategories: foodCategoriesByRecipe.get(row.id) ?? [],
    tags: tagsByRecipe.get(row.id) ?? [],
  }));

  // Compute disjunctive available facet options (hiding 0-recipe options, keeping selected options)
  const [
    timeCandidateRows,
    availMealRows,
    availCuisineRows,
    availFoodCatRows,
    availTagRows,
    allAccessibleTagRows,
  ] = await Promise.all([
    database
      .select({
        prepMinutes: recipesTable.prepMinutes,
        cookMinutes: recipesTable.cookMinutes,
      })
      .from(recipesTable)
      .where(buildFilterWhere(database, userId, filters, "time")),
    database
      .selectDistinct({ value: recipeMealTypesTable.mealType })
      .from(recipeMealTypesTable)
      .innerJoin(recipesTable, eq(recipeMealTypesTable.recipeId, recipesTable.id))
      .where(buildFilterWhere(database, userId, filters, "mealType")),
    database
      .selectDistinct({ value: recipeCuisinesTable.cuisine })
      .from(recipeCuisinesTable)
      .innerJoin(recipesTable, eq(recipeCuisinesTable.recipeId, recipesTable.id))
      .where(buildFilterWhere(database, userId, filters, "cuisine")),
    database
      .selectDistinct({ value: recipeFoodCategoriesTable.foodCategory })
      .from(recipeFoodCategoriesTable)
      .innerJoin(recipesTable, eq(recipeFoodCategoriesTable.recipeId, recipesTable.id))
      .where(buildFilterWhere(database, userId, filters, "foodCategory")),
    database
      .select({
        value: recipeTagsTable.tag,
        cnt: count(),
      })
      .from(recipeTagsTable)
      .innerJoin(recipesTable, eq(recipeTagsTable.recipeId, recipesTable.id))
      .where(buildFilterWhere(database, userId, filters, "tag"))
      .groupBy(recipeTagsTable.tag),
    database
      .select({
        value: recipeTagsTable.tag,
        cnt: count(),
      })
      .from(recipeTagsTable)
      .innerJoin(recipesTable, eq(recipeTagsTable.recipeId, recipesTable.id))
      .where(accessibleWhere)
      .groupBy(recipeTagsTable.tag),
  ]);

  const timeTotals = timeCandidateRows
    .map((r) => getTotalTime(r))
    .filter((t): t is number => t !== null);

  const availableTime = TIME_THRESHOLDS.filter((threshold) => {
    if (filters.time === threshold) return true;
    return timeTotals.some((t) => {
      switch (threshold) {
        case "15":
          return t <= 15;
        case "30":
          return t <= 30;
        case "45":
          return t <= 45;
        case "60":
          return t <= 60;
        case "gt60":
          return t > 60;
      }
    });
  });

  const availMealSet = new Set(availMealRows.map((r) => r.value));
  for (const selected of filters.mealType) availMealSet.add(selected);

  const availCuisineSet = new Set(availCuisineRows.map((r) => r.value));
  for (const selected of filters.cuisine) availCuisineSet.add(selected);

  const availFoodCatSet = new Set(availFoodCatRows.map((r) => r.value));
  for (const selected of filters.foodCategory) availFoodCatSet.add(selected);

  const availTagMap = new Map<string, number>();
  for (const row of availTagRows) availTagMap.set(row.value, row.cnt);
  for (const selected of filters.tag) {
    if (!availTagMap.has(selected)) availTagMap.set(selected, 0);
  }
  const availableTags = [...availTagMap.entries()]
    .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([t]) => t);

  const accessibleTags = [...allAccessibleTagRows]
    .toSorted((a, b) => b.cnt - a.cnt || a.value.localeCompare(b.value))
    .map((r) => r.value);

  const availableOptions: AvailableFacetOptions = {
    time: availableTime,
    mealType: MEAL_TYPES.filter((m) => availMealSet.has(m)),
    cuisine: CUISINES.filter((c) => availCuisineSet.has(c)),
    foodCategory: FOOD_CATEGORIES.filter((f) => availFoodCatSet.has(f)),
    tag: availableTags,
  };

  return {
    items,
    total,
    totalAccessible,
    page,
    pageSize,
    totalPages,
    availableOptions,
    accessibleTags,
  };
}

export async function getAccessibleTagSet(
  database: Database,
  userId: string,
): Promise<Set<string>> {
  const rows = await database
    .selectDistinct({ tag: recipeTagsTable.tag })
    .from(recipeTagsTable)
    .innerJoin(recipesTable, eq(recipeTagsTable.recipeId, recipesTable.id))
    .where(buildAccessibleCondition(database, userId));

  return new Set(rows.map((r) => r.tag));
}
