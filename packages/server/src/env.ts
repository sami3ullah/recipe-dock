/**
 * The Worker's bindings. Hand-written so packages/server does not depend on
 * infra; infra asserts at type level that what Alchemy binds matches this.
 */
export interface Env {
  readonly DB: D1Database
  /** Photo objects: Cover Photos (and later Import Originals). */
  readonly PHOTOS: R2Bucket
  /** Alchemy stage: "prod", "dev", "pr-<n>", "local" or "test". */
  readonly STAGE: string
  readonly BETTER_AUTH_SECRET: string
  readonly GOOGLE_CLIENT_ID: string
  readonly GOOGLE_CLIENT_SECRET: string
  /** Comma-separated hosts Better Auth accepts, e.g. "localhost:5173,*.workers.dev". */
  readonly AUTH_ALLOWED_HOSTS: string
  /** Enables the test-only sign-in endpoint. Never set on prod. */
  readonly TEST_SIGNIN_SECRET?: string
}
