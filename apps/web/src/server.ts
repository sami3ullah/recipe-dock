/**
 * The one Worker (ADR 0001). `/api/*` goes to packages/server before TanStack
 * Start sees the request; everything else is TanStack Start. `queue` and
 * `scheduled` are exported here because Start's server entry keeps only
 * `fetch`.
 */
import type { Env } from "@recipe-dock/server/env"
import { isApiPath, publicRecipeId, worker } from "@recipe-dock/server/worker"
import startEntry from "@tanstack/react-start/server-entry"

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url)
    if (isApiPath(pathname) || pathname === "/sitemap.xml") {
      return worker.fetch(request, env, ctx)
    }
    // Logged-out visitors on a Recipe URL get the server-rendered, edge-cached
    // teaser (if Public), 410 Gone (if it stopped being Public), or a redirect to sign-in.
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      publicRecipeId(pathname) !== null &&
      !(await worker.hasSession(request, env))
    ) {
      return worker.fetch(request, env, ctx)
    }
    // Signed-in Members go straight to My Recipes, never the landing page.
    if (pathname === "/" && (await worker.hasSession(request, env))) {
      return new Response(null, {
        status: 302,
        headers: { location: "/recipes", "cache-control": "private, no-store" },
      })
    }
    return startEntry.fetch(request)
  },
  queue: (batch, env, ctx) => worker.queue(batch, env, ctx),
  scheduled: (controller, env, ctx) => worker.scheduled(controller, env, ctx),
} satisfies ExportedHandler<Env>
