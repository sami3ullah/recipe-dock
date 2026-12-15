import { parseFiltersFromSearchParams } from "@dish-book/shared";
import { Hono } from "hono";
import type { Database } from "../../db/db.js";
import type { AuthType } from "../../middlewares/require-auth.js";
import { listAccessibleRecipes } from "../../repositories/recipes.js";

function parsePositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

export function createRecipesRoutes(database: Database) {
  return new Hono<AuthType>().get("/", async (c) => {
    const { userId } = c.get("auth");
    const url = new URL(c.req.url);
    const filters = parseFiltersFromSearchParams(url.searchParams);
    const page = parsePositiveInt(url.searchParams.get("page") ?? undefined, 1, 1000);
    const pageSize = parsePositiveInt(url.searchParams.get("pageSize") ?? undefined, 24, 100);

    const result = await listAccessibleRecipes(database, userId, filters, { page, pageSize });
    return c.json(result);
  });
}
