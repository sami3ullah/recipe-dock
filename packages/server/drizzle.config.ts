import { defineConfig } from "drizzle-kit"

// `pnpm db:generate` only. Migrations are applied by Alchemy on deploy (and in
// `alchemy dev`) and by the Vitest setup file in tests. Never `push` or
// `migrate` with drizzle-kit: Alchemy owns migration history.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
})
