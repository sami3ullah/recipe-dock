/**
 * The Worker's bindings. Hand-written so packages/server does not depend on
 * infra; infra asserts at type level that what Alchemy binds matches this.
 */
export interface Env {
  readonly DB: D1Database
  /** Photo objects: Cover Photos (and later Import Originals). Read and erased through this binding. */
  readonly PHOTOS: R2Bucket
  /**
   * S3 credentials for PHOTOS as JSON (`endpoint`, `bucketName`, `region`,
   * `accessKeyId`, `secretAccessKey`), for presigning browser uploads. Minted
   * by Alchemy per stage; under `alchemy dev` they point at the local R2.
   */
  readonly PHOTOS_S3: string
  /** Alchemy stage: "prod", "dev", "pr-<n>", "local" or "test". */
  readonly STAGE: string
  readonly BETTER_AUTH_SECRET: string
  readonly GOOGLE_CLIENT_ID: string
  readonly GOOGLE_CLIENT_SECRET: string
  /** Comma-separated hosts Better Auth accepts, e.g. "localhost:5173,*.workers.dev". */
  readonly AUTH_ALLOWED_HOSTS: string
  /** Enables the test-only sign-in endpoint. Never set on prod. */
  readonly TEST_SIGNIN_SECRET?: string
  /** Comma-separated emails granted the Moderator role via config (in addition to DB). */
  readonly MODERATOR_EMAILS?: string
  /** Cloudflare Queue for background Import jobs. */
  readonly IMPORT_QUEUE?: Queue
  /** Workers AI binding for Gemma 4 26B Import reader. */
  readonly AI?: Ai
}
