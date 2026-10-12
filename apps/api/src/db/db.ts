import "dotenv/config";
import { drizzle } from "drizzle-orm/libsql";

const url = process.env.DB_FILE_NAME;

if (!url) throw new Error("Database URL is missing");

export const db = drizzle(url);
