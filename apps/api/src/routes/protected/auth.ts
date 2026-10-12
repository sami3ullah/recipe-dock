import { Hono } from "hono";
import { logoutController } from "../../controllers/auth.js";

export const authRoutes = new Hono().get("/logout", ...logoutController);
