import { Hono } from "hono";
import { env } from "../../config.js";
import { db, type Database } from "../../db/db.js";
import { createRequireAuth } from "../../middlewares/require-auth.js";
import { authRoutes } from "./auth.js";
import { createQuickFiltersRoutes } from "./quick-filters.js";
import { createRecipesRoutes } from "./recipes.js";

export function createProtectedRoutes(
  database: Database = db,
  allowDevFallback = env.NODE_ENV === "development",
) {
  return new Hono()
    .use("*", createRequireAuth(database, allowDevFallback))
    .route("/auth", authRoutes)
    .route("/recipes", createRecipesRoutes(database))
    .route("/quick-filters", createQuickFiltersRoutes(database));
}

export const protectedRoutes = createProtectedRoutes();
