/**
 * The Worker surface of packages/server: `/api/*`, `queue` and `scheduled`.
 * apps/web's server entry routes `/api/*` here before TanStack Start sees it.
 *
 * `makeWorker` takes the swappable ports (AuthSession, Clock, later AiReader)
 * so tests build the same Worker with fakes; `worker` is production.
 */
import { Effect, Layer } from "effect"
import { HttpRouter } from "effect/http"

import type { AuthSession } from "@recipe-dock/domain"
import { dailyCleanup } from "@recipe-dock/domain"

import { AuthSessionLive } from "./auth/auth-session-live.ts"
import { getAuth } from "./auth/auth.ts"
import { DbLive } from "./db/db.ts"
import { EngagementStoreD1 } from "./engagement/engagement-store-d1.ts"
import type { Env } from "./env.ts"
import { GroupStoreD1 } from "./groups/group-store-d1.ts"
import { ApiLive } from "./handlers.ts"
import { MemberStoreD1 } from "./members/member-store-d1.ts"
import { PhotoStoreR2 } from "./photos/photo-store-r2.ts"
import { RecipeStoreD1 } from "./recipes/recipe-store-d1.ts"

/** Ports that differ between production and tests. Clock defaults to the live clock. */
export type Ports = (env: Env) => Layer.Layer<AuthSession>

type WebHandler = (request: Request) => Promise<Response>

/** API responses are never cached, unless the endpoint says otherwise (Cover Photos). */
const noStore = (response: Response) => {
  if (response.headers.has("cache-control")) return response
  const headers = new Headers(response.headers)
  headers.set("cache-control", "private, no-store")
  return new Response(response.body, { status: response.status, headers })
}

export const isApiPath = (pathname: string) => pathname === "/api" || pathname.startsWith("/api/")

const isAuthPath = (pathname: string) =>
  pathname === "/api/auth" || pathname.startsWith("/api/auth/")

/** The adapters behind the domain's stores, on this Worker's bindings. */
const adapters = (env: Env) =>
  Layer.mergeAll(MemberStoreD1, RecipeStoreD1, EngagementStoreD1, GroupStoreD1).pipe(
    Layer.provide(DbLive(env.DB)),
    Layer.merge(PhotoStoreR2(env.PHOTOS, env.PHOTOS_S3)),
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
    /** Handles `/api/*` only. */
    async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
      const { pathname } = new URL(request.url)
      if (isAuthPath(pathname)) return noStore(await getAuth(env).handler(request))
      if (isApiPath(pathname)) return noStore(await apiHandler(env)(request))
      return new Response("Not found", { status: 404 })
    },

    /** Import and Data Export consumers arrive in later tickets. */
    async queue(batch: MessageBatch, _env: Env, _ctx: ExecutionContext): Promise<void> {
      batch.ackAll()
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

export const worker = makeWorker(AuthSessionLive)
