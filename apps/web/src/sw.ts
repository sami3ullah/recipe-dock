/// <reference lib="webworker" />
import { clientsClaim } from "workbox-core"
import { cleanupOutdatedCaches, type PrecacheEntry, precacheAndRoute } from "workbox-precaching"
import { registerRoute } from "workbox-routing"
import { NetworkFirst } from "workbox-strategies"

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<PrecacheEntry | string>
}

const SHELL_CACHE = "recipe-dock-shell-v1"
const ASSETS_CACHE = "recipe-dock-assets-v1"
const CANONICAL_SHELL_URL = "/recipes"

/** Signed-in client-only routes (`ssr: false`) that share the app shell HTML. */
const APP_SHELL_PREFIXES = [
  "/recipes",
  "/favorites",
  "/groups",
  "/explore",
  "/settings",
  "/recently-deleted",
  "/members",
] as const

const isAppShellPath = (pathname: string): boolean =>
  APP_SHELL_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))

void self.skipWaiting()
clientsClaim()

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        fetch(CANONICAL_SHELL_URL, { credentials: "same-origin" }).then((response) => {
          if (response.ok && response.type === "basic") {
            return cache.put(CANONICAL_SHELL_URL, response)
          }
          return undefined
        }),
      )
      .catch(() => undefined),
  )
})

cleanupOutdatedCaches()
// Precache shell, self-hosted fonts and all technique drawings (bundled with the app).
// oxlint-disable-next-line eslint/no-underscore-dangle
precacheAndRoute(self.__WB_MANIFEST)

// Navigation to any signed-in app route: network-first, falling back to the
// cached app shell so the app opens from the home-screen icon with no signal.
registerRoute(
  ({ request, url }) =>
    request.mode === "navigate" &&
    url.origin === self.location.origin &&
    isAppShellPath(url.pathname),
  async ({ request }) => {
    const cache = await caches.open(SHELL_CACHE)
    try {
      const response = await fetch(request)
      if (response.ok && response.type === "basic") {
        await cache.put(CANONICAL_SHELL_URL, response.clone())
      }
      return response
    } catch {
      const cached = (await cache.match(request)) ?? (await cache.match(CANONICAL_SHELL_URL))
      if (cached !== undefined) return cached
      return Response.error()
    }
  },
)

// Same-origin app assets (JS, CSS, self-hosted fonts, icons, manifest) — never `/api/*`
// and never Cover Photos (`/api/recipes/*/cover/*`).
registerRoute(
  ({ request, url }) => {
    if (request.method !== "GET") return false
    if (url.origin !== self.location.origin) return false
    if (url.pathname.startsWith("/api/")) return false
    if (request.mode === "navigate") return false
    if (
      request.destination === "script" ||
      request.destination === "style" ||
      request.destination === "font" ||
      request.destination === "manifest" ||
      request.destination === "image"
    ) {
      return true
    }
    return (
      url.pathname.startsWith("/assets/") ||
      url.pathname.startsWith("/@vite/") ||
      url.pathname.startsWith("/@fs/") ||
      url.pathname.startsWith("/@id/") ||
      url.pathname.startsWith("/src/") ||
      url.pathname.startsWith("/node_modules/")
    )
  },
  new NetworkFirst({
    cacheName: ASSETS_CACHE,
  }),
)
