import { eq } from "drizzle-orm";
import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { env } from "../config.js";
import { db, type Database } from "../db/db.js";
import { usersTable } from "../db/schema.js";
import { validateSessionToken } from "../services/sessions.js";
import { apiErrors } from "../utils/contstants/api-basic-errors.js";

const DEMO_USER_EMAIL = "demo@dishbook.local";

export type AuthType = {
  Variables: {
    auth: {
      userId: string;
      sessionId: string;
    };
  };
};

export function createRequireAuth(
  database: Database = db,
  allowDevFallback = env.NODE_ENV === "development",
) {
  return createMiddleware<AuthType>(async (c, next) => {
    const token = getCookie(c, "session");

    if (token) {
      const auth = await validateSessionToken(token, database);
      if (auth) {
        c.set("auth", auth);
        await next();
        return;
      }
      return c.json({ message: apiErrors.unauthorized }, 401);
    }

    if (allowDevFallback) {
      const [demoUser] = await database
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(eq(usersTable.email, DEMO_USER_EMAIL))
        .limit(1);

      if (demoUser) {
        c.set("auth", { userId: demoUser.id, sessionId: "dev-session" });
        await next();
        return;
      }
    }

    return c.json({ message: apiErrors.unauthorized }, 401);
  });
}

export const requiredAuth = createRequireAuth();
