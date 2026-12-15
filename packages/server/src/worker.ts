/**
 * The Worker surface of packages/server: `/api/*`, `queue` and `scheduled`.
 * apps/web's server entry routes `/api/*` here before TanStack Start sees it.
 *
 * `makeWorker` takes the swappable ports (AuthSession, Clock, later AiReader)
 * so tests build the same Worker with fakes; `worker` is production.
 */
import { Effect, Layer } from "effect"
import { HttpRouter } from "effect/http"

import type { AiReader, AuthSession } from "@recipe-dock/domain"
import {
  dailyCleanup,
  DataExportId,
  ImportId,
  processDataExport,
  processImport,
  publicSitemap,
  RecipeId,
  viewTeaser,
} from "@recipe-dock/domain"

import { DataExportQueueCF } from "./account/data-export-queue-cf.ts"
import { DataExportStoreD1 } from "./account/data-export-store-d1.ts"

import { AuthSessionLive } from "./auth/auth-session-live.ts"
import { getAuth } from "./auth/auth.ts"
import { DbLive } from "./db/db.ts"
import { EngagementStoreD1 } from "./engagement/engagement-store-d1.ts"
import type { Env } from "./env.ts"
import { GroupStoreD1 } from "./groups/group-store-d1.ts"
import { ApiLive } from "./handlers.ts"
import { AiReaderLive } from "./imports/ai-reader-workers.ts"
import { ImportQueueCF } from "./imports/import-queue-cf.ts"
import { ImportStoreD1 } from "./imports/import-store-d1.ts"
import { MemberStoreD1 } from "./members/member-store-d1.ts"
import { ReportStoreD1 } from "./moderation/report-store-d1.ts"
import { NotificationStoreD1 } from "./notifications/notification-store-d1.ts"
import { PhotoStoreR2 } from "./photos/photo-store-r2.ts"
import { QuickFilterStoreD1 } from "./recipes/quick-filter-store-d1.ts"
import { RecipeStoreD1 } from "./recipes/recipe-store-d1.ts"
import { renderGoneHtml, renderSitemapXml, renderTeaserHtml } from "./teaser/render-teaser.ts"
import { getCachedTeaser, putCachedTeaser, TeaserCacheLive } from "./teaser/teaser-cache.ts"

/** Ports that differ between production and tests. Clock defaults to the live clock. */
export type Ports = (env: Env) => Layer.Layer<AuthSession | AiReader>

type WebHandler = (request: Request) => Promise<Response>

/**
 * Keep Cloudflare's outer CDN from caching `/recipes/:id` in front of the
 * Worker; the Worker manages edge caching via `caches.default` so
 * `purgeTeaser` takes effect immediately and signed-in cookies are never crossed.
 */
const withEdgeBypass = (response: Response) => {
  const headers = new Headers(response.headers)
  headers.set("cdn-cache-control", "no-store")
  headers.set("vary", "Cookie")
  return new Response(response.body, { status: response.status, headers })
}

/** API responses are never cached, unless the endpoint says otherwise (Cover Photos). */
const noStore = (response: Response) => {
  if (response.headers.has("cache-control")) return response
  const headers = new Headers(response.headers)
  headers.set("cache-control", "private, no-store")
  return new Response(response.body, { status: response.status, headers })
}

export const isApiPath = (pathname: string) => pathname === "/api" || pathname.startsWith("/api/")

/** Returns the RecipeId for `/recipes/:id` (excluding `/recipes/new`), or null. */
export const publicRecipeId = (pathname: string): RecipeId | null => {
  const match = /^\/recipes\/([^/]+)$/.exec(pathname)
  if (match === null) return null
  const id = decodeURIComponent(match[1] ?? "")
  return id === "" || id === "new" ? null : RecipeId.make(id)
}

const isAuthPath = (pathname: string) =>
  pathname === "/api/auth" || pathname.startsWith("/api/auth/")

/** The adapters behind the domain's stores, on this Worker's bindings. */
const adapters = (env: Env) =>
  Layer.mergeAll(
    MemberStoreD1(env.MODERATOR_EMAILS),
    RecipeStoreD1,
    QuickFilterStoreD1,
    EngagementStoreD1,
    GroupStoreD1,
    NotificationStoreD1,
    ReportStoreD1,
    ImportStoreD1,
    DataExportStoreD1,
  ).pipe(
    Layer.provide(DbLive(env.DB)),
    Layer.merge(PhotoStoreR2(env.PHOTOS, env.PHOTOS_S3)),
    Layer.merge(TeaserCacheLive),
    Layer.merge(ImportQueueCF(env.IMPORT_QUEUE)),
    Layer.merge(DataExportQueueCF(env.IMPORT_QUEUE)),
  )

export const makeWorker = (ports: Ports) => {
  // Built once per isolate (per env), never per request: layer construction
  // does no I/O, and D1 is a binding rather than a connection.
  const handlers = new WeakMap<Env, WebHandler>()

  const apiHandler = (env: Env): WebHandler => {
    const existing = handlers.get(env)
    if (existing !== undefined) return existing
    const { handler } = HttpRouter.toWebHandler(
      ApiLive.pipe(Layer.provide([adapters(env), ports(env)])),
      { disableLogger: true },
    )
    handlers.set(env, handler)
    return handler
  }

  return {
    /** Handles `/api/*`, `/sitemap.xml` and logged-out `/recipes/:id` teasers. */
    async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
      const url = new URL(request.url)
      const { pathname } = url
      if (isAuthPath(pathname)) return noStore(await getAuth(env).handler(request))
      if (isApiPath(pathname)) return noStore(await apiHandler(env)(request))

      if (pathname === "/sitemap.xml" && (request.method === "GET" || request.method === "HEAD")) {
        const entries = await Effect.runPromise(
          publicSitemap().pipe(Effect.provide(Layer.mergeAll(adapters(env), ports(env)))),
        )
        return new Response(renderSitemapXml(entries, url.origin), {
          status: 200,
          headers: {
            "content-type": "application/xml; charset=utf-8",
            "cache-control": "public, max-age=3600, s-maxage=3600",
          },
        })
      }

      const recipeId =
        request.method === "GET" || request.method === "HEAD" ? publicRecipeId(pathname) : null
      if (recipeId !== null) {
        const cached = await getCachedTeaser(recipeId)
        if (cached !== undefined) return withEdgeBypass(cached)
        const result = await Effect.runPromise(
          viewTeaser(recipeId).pipe(
            Effect.map((teaser) => ({ kind: "teaser" as const, teaser })),
            Effect.catchTag("RecipeTeaserGone", () => Effect.succeed({ kind: "gone" as const })),
            Effect.catchTag("RecipeNotAvailable", () =>
              Effect.succeed({ kind: "notAvailable" as const }),
            ),
            Effect.provide(Layer.mergeAll(adapters(env), ports(env))),
          ),
        )
        if (result.kind === "teaser") {
          const res = new Response(renderTeaserHtml(result.teaser, url.origin), {
            status: 200,
            headers: {
              "content-type": "text/html; charset=utf-8",
              "cache-control": "public, max-age=0, must-revalidate, s-maxage=86400",
            },
          })
          ctx.waitUntil(putCachedTeaser(recipeId, res.clone()))
          return withEdgeBypass(res)
        }
        if (result.kind === "gone") {
          return new Response(renderGoneHtml(recipeId), {
            status: 410,
            headers: {
              "content-type": "text/html; charset=utf-8",
              "cache-control": "private, no-store",
              "x-robots-tag": "noindex",
            },
          })
        }
        return new Response(null, {
          status: 302,
          headers: {
            location: `/sign-in?redirect=${encodeURIComponent(`/recipes/${recipeId}`)}`,
            "cache-control": "private, no-store",
            "x-robots-tag": "noindex",
          },
        })
      }

      return new Response("Not found", { status: 404 })
    },

    /** Runs background Import jobs (and later Data Export). */
    async queue(batch: MessageBatch, env: Env, _ctx: ExecutionContext): Promise<void> {
      const layer = Layer.mergeAll(adapters(env), ports(env))
      const jobs: Array<Effect.Effect<void>> = []
      for (const message of batch.messages) {
        const body: unknown = message.body
        if (
          typeof body === "object" &&
          body !== null &&
          "kind" in body &&
          body.kind === "import" &&
          "importId" in body &&
          typeof body.importId === "string"
        ) {
          const importId = ImportId.make(body.importId)
          jobs.push(
            processImport(importId).pipe(
              Effect.provide(layer),
              Effect.ensuring(Effect.sync(() => message.ack())),
            ),
          )
        } else if (
          typeof body === "object" &&
          body !== null &&
          "kind" in body &&
          body.kind === "export" &&
          "exportId" in body &&
          typeof body.exportId === "string"
        ) {
          const exportId = DataExportId.make(body.exportId)
          jobs.push(
            processDataExport(exportId).pipe(
              Effect.provide(layer),
              Effect.ensuring(Effect.sync(() => message.ack())),
            ),
          )
        } else {
          message.ack()
        }
      }
      await Effect.runPromise(Effect.forEach(jobs, (job) => job, { concurrency: 1 }))
    },

    /**
     * The daily Cron Trigger: erases what Recipe Dock promised to erase
     * (`dailyCleanup` in the domain lists the tasks). Time comes from the
     * Clock port, so tests run it at any date.
     */
    async scheduled(_controller: ScheduledController, env: Env, _ctx: ExecutionContext) {
      await Effect.runPromise(
        dailyCleanup.pipe(Effect.provide(Layer.mergeAll(adapters(env), ports(env)))),
      )
    },

    /** True when the request carries a live session (used to send Members past the landing page). */
    async hasSession(request: Request, env: Env): Promise<boolean> {
      if (!(request.headers.get("cookie") ?? "").includes("session_token")) return false
      const session = await getAuth(env).api.getSession({
        headers: request.headers,
        request,
        asResponse: false,
      })
      return session !== null
    },
  }
}

export const worker = makeWorker((env) => Layer.mergeAll(AuthSessionLive(env), AiReaderLive(env)))
