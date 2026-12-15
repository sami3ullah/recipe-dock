/**
 * Recipe Dock infrastructure: one Worker (ADR 0001) plus its D1 database and
 * R2 photo bucket.
 *
 * Stages (always set ALCHEMY_STAGE or --stage explicitly; see package.json):
 * - `local`: `pnpm dev`. Local workerd and simulated D1, state in `.alchemy/`.
 *   Never touches Cloudflare.
 * - `dev`: the shared deployed stage, parent of every PR Preview.
 * - `prod`: production.
 * - `pr-<n>`: a Cloudflare Worker Preview of `dev` with its own D1, behind
 *   Cloudflare Access. Real Google sign-in is off there; tests use the
 *   test-only sign-in.
 *
 * State for deployed stages lives in our Cloudflare account (`Cloudflare.state()`).
 */
import * as Cloudflare from "@alchemy.run/cloudflare"
import type { Env } from "@recipe-dock/server/env"
import * as Alchemy from "alchemy"
import * as Config from "effect/Config"
import * as Effect from "effect/Effect"

const APP = "recipe-dock"
const PROD_DOMAIN = "recipedock.samidev.me"
/** `RECIPE_DOCK_PORT` lets parallel checkouts each run their own local stack (and e2e). */
const LOCAL_PORT = Number(process.env["RECIPE_DOCK_PORT"] ?? 5173)

const isLocal = process.env["ALCHEMY_STAGE"] === "local"
const isPreview = (s: string) => s.startsWith("pr-")

export const Database = Cloudflare.D1.Database("Database", {
  // drizzle-kit output, committed. Alchemy is the only thing that applies it.
  migrations: "../packages/server/drizzle",
})

/**
 * Cover Photos (and later Import Originals). Browsers upload straight to R2
 * with presigned URLs, so R2 must accept their cross-origin PUT. The URL's
 * signature (type and size signed in, 10 minutes) is what guards uploads, not
 * the origin; Previews live on changing workers.dev hosts, so any origin may PUT.
 */
export const Photos = Cloudflare.R2.Bucket(
  "Photos",
  Effect.gen(function* () {
    const { stage } = yield* Alchemy.Stack
    return {
      // PR Preview buckets hold disposable E2E uploads; allow `alchemy destroy`
      // on PR close to empty and delete them without failing with BucketNotEmpty.
      forceDestroy: isPreview(stage),
      cors: [
        {
          allowedMethods: ["PUT" as const],
          allowedOrigins: ["*"],
          allowedHeaders: ["content-type", "cf-access-client-id", "cf-access-client-secret"],
          maxAgeSeconds: 3600,
        },
      ],
    }
  }),
)

/** Background Import queue (consumed by the same Worker, ADR 0001). */
export const ImportQueue = Cloudflare.Queues.Queue("ImportQueue")

/** Hosts Better Auth accepts per stage. Prod uses its custom domain; Previews live on workers.dev. */
const authHosts = (s: string) => {
  if (s === "local") return `localhost:${LOCAL_PORT},127.0.0.1:${LOCAL_PORT}`
  if (s === "prod") return `${PROD_DOMAIN},${APP}-prod.*.workers.dev`
  if (isPreview(s)) return `*-${APP}-dev.*.workers.dev`
  return `${APP}-${s}.*.workers.dev`
}

/** Local development needs no secrets; deployed stages read them from the environment. */
const secret = (name: string, localValue: string) =>
  isLocal ? Config.succeed(localValue) : Config.Redacted(name)

export const Web = Cloudflare.Website.Vite(
  "Web",
  Effect.gen(function* () {
    const { stage } = yield* Alchemy.Stack
    const base = {
      rootDir: "../apps/web",
      // Rebuild when any workspace package changes, not only apps/web.
      memo: {
        include: ["**/*", "../../packages/*/src/**", "../../packages/*/drizzle/**"],
        lockfile: true,
      },
      dev: { port: LOCAL_PORT, strictPort: true },
      env: {
        DB: Database,
        PHOTOS: Photos,
        // S3 credentials scoped to the bucket, minted by Alchemy (local R2 under `alchemy dev`).
        PHOTOS_S3: Cloudflare.R2.S3Credentials(Photos, { access: "read-write" }),
        IMPORT_QUEUE: ImportQueue,
        ...(isLocal ? {} : { AI: Cloudflare.Workers.AI() }),
        STAGE: stage,
        AUTH_ALLOWED_HOSTS: authHosts(stage),
        BETTER_AUTH_SECRET: secret(
          "BETTER_AUTH_SECRET",
          "local-only-secret-local-only-secret-0000",
        ),
        GOOGLE_CLIENT_ID: isLocal
          ? Config.String("GOOGLE_CLIENT_ID").pipe(Config.withDefault("local-google-client-id"))
          : Config.String("GOOGLE_CLIENT_ID"),
        GOOGLE_CLIENT_SECRET: isLocal
          ? Config.String("GOOGLE_CLIENT_SECRET").pipe(Config.withDefault("local-google-secret"))
          : Config.Redacted("GOOGLE_CLIENT_SECRET"),
        // The test-only sign-in exists on local, dev and Previews, never on prod.
        ...(stage === "prod"
          ? {}
          : { TEST_SIGNIN_SECRET: secret("TEST_SIGNIN_SECRET", "local-test-signin-secret") }),
        ...(isLocal || isPreview(stage) ? { MODERATOR_EMAILS: "moderator@example.com" } : {}),
      },
      observability: {
        enabled: true,
        headSamplingRate: 1,
        logs: { enabled: true, invocationLogs: true },
      },
    }
    if (isPreview(stage)) {
      const parent = yield* Cloudflare.Worker.ref("Web", { stage: "dev" })
      return { ...base, preview: { of: parent, message: `PR ${stage}` } }
    }
    return {
      ...base,
      name: `${APP}-${stage}`,
      ...(stage === "prod" ? { domain: PROD_DOMAIN } : {}),
      // The daily cleanup (packages/domain/src/daily-cleanup.ts).
      crons: stage === "local" ? [] : ["0 3 * * *"],
    }
  }),
)

export default Alchemy.Stack(
  APP,
  {
    providers: Cloudflare.providers(),
    state: isLocal ? Alchemy.localState() : Cloudflare.state(),
  },
  Effect.gen(function* () {
    const web = yield* Web
    const { stage } = yield* Alchemy.Stack
    if (!isPreview(stage)) {
      const importQueue = yield* ImportQueue
      yield* Cloudflare.Queues.Consumer("ImportConsumer", {
        queueId: importQueue.queueId,
        scriptName: web.workerName,
        settings: { batchSize: 1, maxRetries: 3 },
      })
    }
    return { url: web.url }
  }),
)

// Keep the bindings Alchemy creates in step with the Env packages/server expects.
type Bound = Cloudflare.InferEnv<typeof Web>
type _EnvMatches = Bound extends Env ? true : never
export const envMatches: _EnvMatches = true
