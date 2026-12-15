import { Hono } from "hono";
import { logger } from "hono/logger";
import { env } from "./config.js";
import { db, type Database } from "./db/db.js";
import { createProtectedRoutes } from "./routes/protected/index.js";
import { publicRoutes } from "./routes/public/index.js";

export interface CreateAppOptions {
  db?: Database;
  allowDevFallback?: boolean;
  enableLogger?: boolean;
}

export function createApp(options: CreateAppOptions = {}) {
  const database = options.db ?? db;
  const allowDevFallback = options.allowDevFallback ?? env.NODE_ENV === "development";
  const enableLogger = options.enableLogger ?? env.NODE_ENV !== "test";

  const hono = new Hono();

  if (enableLogger) {
    hono.use("*", logger());
  }

  hono.route("/api/v1", publicRoutes);
  hono.route("/api/v1", createProtectedRoutes(database, allowDevFallback));

  return hono;
}

export const app = createApp();
