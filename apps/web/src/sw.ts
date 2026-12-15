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
const SHARE_TARGET_CACHE = "rd-share-target-v1"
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

// Android PWA Web Share Target: accept shared text and/or photos via multipart
// POST /import, stash them briefly in Cache Storage, and redirect 303 to
// `/import?shared=1` where the Import screen consumes and clears the bucket.
registerRoute(
  ({ request, url }) =>
    request.method === "POST" && url.origin === self.location.origin && url.pathname === "/import",
  async ({ request }) => {
    try {
      const formData = await request.formData()
      const cache = await caches.open(SHARE_TARGET_CACHE)
      const existing = await cache.keys()
      await Promise.all(existing.map((key) => cache.delete(key)))

      const readField = (name: string): string | undefined => {
        const value = formData.get(name)
        return typeof value === "string" && value.trim() !== "" ? value : undefined
      }

      const rawFiles = formData
        .getAll("photos")
        .filter((entry): entry is File => entry instanceof File && entry.size > 0)

      const files = await Promise.all(
        rawFiles.map(async (file, index) => {
          const key = `/__share-target/file-${index}`
          const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
          const type = file.type || (isPdf ? "application/pdf" : "image/jpeg")
          const name = file.name || (isPdf ? `recipe-${index + 1}.pdf` : `photo-${index + 1}.jpg`)
          await cache.put(key, new Response(file, { headers: { "content-type": type } }))
          return { key, name, type }
        }),
      )

      const meta = {
        title: readField("title"),
        text: readField("text"),
        url: readField("url"),
        files,
      }
      await cache.put(
        "/__share-target/meta",
        new Response(JSON.stringify(meta), {
          headers: { "content-type": "application/json" },
        }),
      )
    } catch {
      // Fall through to `/import` even if parsing fails.
    }
    return Response.redirect("/import?shared=1", 303)
  },
  "POST",
)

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
