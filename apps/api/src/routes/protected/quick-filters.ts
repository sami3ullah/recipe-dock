import { updateQuickFiltersSchema } from "@dish-book/shared";
import { Hono } from "hono";
import type { Database } from "../../db/db.js";
import type { AuthType } from "../../middlewares/require-auth.js";
import {
  getUserQuickFilters,
  resetUserQuickFilters,
  saveUserQuickFilters,
} from "../../repositories/quick-filters.js";

export function createQuickFiltersRoutes(database: Database) {
  return new Hono<AuthType>()
    .get("/", async (c) => {
      const { userId } = c.get("auth");
      const result = await getUserQuickFilters(database, userId);
      return c.json(result);
    })
    .put("/", async (c) => {
      const { userId } = c.get("auth");
      let rawBody: unknown;
      try {
        rawBody = await c.req.json();
      } catch {
        return c.json({ message: "Invalid JSON body" }, 400);
      }

      const parsed = updateQuickFiltersSchema.safeParse(rawBody);
      if (!parsed.success) {
        return c.json(
          {
            message: "Invalid quick filters payload",
            issues: parsed.error.issues,
          },
          400,
        );
      }

      const result = await saveUserQuickFilters(database, userId, parsed.data.items);
      return c.json(result);
    })
    .delete("/", async (c) => {
      const { userId } = c.get("auth");
      const result = await resetUserQuickFilters(database, userId);
      return c.json(result);
    });
}
