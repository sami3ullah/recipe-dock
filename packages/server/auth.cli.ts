/**
 * Dev-time only: lets the Better Auth CLI (`pnpm auth:schema`) generate the
 * auth tables into our Drizzle schema. Never bundled.
 */
import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2"
import { betterAuth } from "better-auth"
import { drizzle } from "drizzle-orm/d1"

import { authOptions } from "./src/auth/options.ts"

export const auth = betterAuth({
  ...authOptions({
    googleClientId: "cli",
    googleClientSecret: "cli",
    secret: "cli".repeat(11),
    allowedHosts: ["localhost"],
  }),
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the CLI never queries
  database: drizzleAdapter(drizzle({} as D1Database), { provider: "sqlite" }),
})
