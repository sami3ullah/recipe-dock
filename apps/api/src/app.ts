import { Hono } from "hono";
import { logger } from "hono/logger";
import { publicRoutes } from "./routes/public/index.js";

export const app = new Hono();

app.use("*", logger());
app.route("/api/v1", publicRoutes);
