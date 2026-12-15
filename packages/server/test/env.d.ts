import type { D1Migration } from "cloudflare:test"

import type { Env } from "../src/env.ts"

declare global {
  namespace Cloudflare {
    interface Env extends RecipeDockEnv {
      readonly TEST_MIGRATIONS: D1Migration[]
      readonly TEST_SIGNIN_SECRET: string
    }
  }
}

type RecipeDockEnv = Omit<Env, "TEST_SIGNIN_SECRET">
