import { Hono } from "hono";
import { authRoutes } from "./auth.js";
import { requiredAuth } from "../../middlewares/require-auth.js";

export const protectedRoutes = new Hono()
  .use("*", requiredAuth)
  .route("/auth", authRoutes);
