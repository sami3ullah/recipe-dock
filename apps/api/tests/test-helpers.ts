import type { Cuisine, FoodCategory, MealType, RecipeIconKind } from "@dish-book/shared";
import { migrate } from "drizzle-orm/libsql/migrator";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../src/app.js";
import { createDb, type Database } from "../src/db/db.js";
import {
  recipeCuisinesTable,
  recipeFoodCategoriesTable,
  recipeMealTypesTable,
  recipeSharesTable,
  recipesTable,
  recipeTagsTable,
  sessionsTable,
  usersTable,
} from "../src/db/schema.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_FOLDER = path.resolve(currentDir, "../drizzle");

export interface TestContext {
  db: Database;
  app: ReturnType<typeof createApp>;
  cleanup: () => void;
}

export async function createTestContext(): Promise<TestContext> {
  const dir = mkdtempSync(path.join(tmpdir(), "dish-book-test-"));
  const dbPath = path.join(dir, "test.db");
  const db = createDb(`file:${dbPath}`);
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  const app = createApp({ db, allowDevFallback: false });

  return {
    db,
    app,
    cleanup: () => {
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export async function createUserWithSession(
  db: Database,
  input: { email: string; firstName: string; lastName?: string },
): Promise<{ userId: string; cookie: string }> {
  const [user] = await db
    .insert(usersTable)
    .values({
      email: input.email,
      firstName: input.firstName,
      lastName: input.lastName ?? "Tester",
      dateOfBirth: "1995-01-01",
      passwordHash: "hash",
    })
    .returning();

  const token = randomBytes(32).toString("base64url");
  const hashed = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await db.insert(sessionsTable).values({
    id: hashed,
    userId: user.id,
    expiresAt,
  });

  return { userId: user.id, cookie: `session=${token}` };
}

export async function insertTestRecipe(
  db: Database,
  input: {
    ownerId: string;
    title: string;
    servings?: string;
    prepMinutes?: number | null;
    cookMinutes?: number | null;
    status?: "Draft" | "Importing" | null;
    icon?: RecipeIconKind;
    mealTypes?: MealType[];
    cuisines?: Cuisine[];
    foodCategories?: FoodCategory[];
    tags?: string[];
    sharedWith?: string[];
  },
): Promise<string> {
  const [recipe] = await db
    .insert(recipesTable)
    .values({
      ownerId: input.ownerId,
      title: input.title,
      servings: input.servings ?? "4 people",
      prepMinutes: input.prepMinutes ?? null,
      cookMinutes: input.cookMinutes ?? null,
      status: input.status ?? null,
      icon: input.icon ?? "pot",
    })
    .returning();

  if (input.mealTypes?.length) {
    await db
      .insert(recipeMealTypesTable)
      .values(input.mealTypes.map((mealType) => ({ recipeId: recipe.id, mealType })));
  }
  if (input.cuisines?.length) {
    await db
      .insert(recipeCuisinesTable)
      .values(input.cuisines.map((cuisine) => ({ recipeId: recipe.id, cuisine })));
  }
  if (input.foodCategories?.length) {
    await db
      .insert(recipeFoodCategoriesTable)
      .values(input.foodCategories.map((foodCategory) => ({ recipeId: recipe.id, foodCategory })));
  }
  if (input.tags?.length) {
    await db
      .insert(recipeTagsTable)
      .values(input.tags.map((tag) => ({ recipeId: recipe.id, tag })));
  }
  if (input.sharedWith?.length) {
    await db
      .insert(recipeSharesTable)
      .values(input.sharedWith.map((userId) => ({ recipeId: recipe.id, userId, role: "viewer" })));
  }

  return recipe.id;
}
