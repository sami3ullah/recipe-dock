import { Hono } from "hono";
import { loginController, signupController } from "../../controllers/auth.js";

export const authRoutes = new Hono();

authRoutes.post("/login", ...loginController);
authRoutes.post("/sign-up", ...signupController);
