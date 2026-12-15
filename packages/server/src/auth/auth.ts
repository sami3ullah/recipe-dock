import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2"
import { betterAuth } from "better-auth"
import { drizzle } from "drizzle-orm/d1"

import * as schema from "../db/schema.ts"
import type { Env } from "../env.ts"
import { authOptions } from "./options.ts"
import { testSignIn } from "./test-sign-in.ts"

export const testSignInEnabled = (env: Env) =>
  env.STAGE !== "prod" && (env.TEST_SIGNIN_SECRET ?? "") !== ""

const make = (env: Env) =>
  betterAuth({
    ...authOptions({
      googleClientId: env.GOOGLE_CLIENT_ID,
      googleClientSecret: env.GOOGLE_CLIENT_SECRET,
      secret: env.BETTER_AUTH_SECRET,
      allowedHosts: env.AUTH_ALLOWED_HOSTS.split(",").map((h) => h.trim()),
      plugins:
        testSignInEnabled(env) && env.TEST_SIGNIN_SECRET !== undefined
          ? [testSignIn(env.TEST_SIGNIN_SECRET)]
          : [],
    }),
    database: drizzleAdapter(drizzle(env.DB, { relations: schema.relations }), {
      provider: "sqlite",
      schema,
    }),
  })

export type Auth = ReturnType<typeof make>

// One Better Auth instance per isolate: building it costs CPU, and D1 is a
// binding rather than a connection, so sharing it across requests is safe.
const instances = new WeakMap<Env, Auth>()

export const getAuth = (env: Env): Auth => {
  const existing = instances.get(env)
  if (existing !== undefined) return existing
  const auth = make(env)
  instances.set(env, auth)
  return auth
}
