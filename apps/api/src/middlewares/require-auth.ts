import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { apiErrors } from "../utils/contstants/api-basic-errors.js";
import { validateSessionToken } from "../services/sessions.js";

export type AuthType = {
  Variables: {
    auth: {
      userId: string;
      sessionId: string;
    };
  };
};

export const requiredAuth = createMiddleware<AuthType>(async (c, next) => {
  const token = getCookie(c, "session");

  if (!token) {
    return c.json({ message: apiErrors.unauthorized }, 401);
  }

  const auth = await validateSessionToken(token);

  if (!auth) {
    return c.json({ message: apiErrors.unauthorized }, 401);
  }

  c.set("auth", auth);
  await next();
});
