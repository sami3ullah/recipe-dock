import { Hono } from "hono";
import { authRoutes } from "./auth.js";

export const publicRoutes = new Hono()
  .get("/", (c) => c.text("the server is up and running ^_^"))
  .route("/auth", authRoutes);
