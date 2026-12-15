import { drizzle } from "drizzle-orm/libsql";
import { env } from "../config.js";

export function createDb(url: string) {
  return drizzle(url);
}

export type Database = ReturnType<typeof createDb>;

export const db: Database = createDb(env.DB_FILE_NAME);
