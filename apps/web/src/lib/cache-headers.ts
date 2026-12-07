/**
 * Response headers for fully static, signed-out pages, for a route's
 * `headers` option. They hold no per-visitor content, so shared caches (the
 * edge) may keep them for a day.
 *
 * The landing page tells browsers to check back every time (`max-age=0`):
 * the Worker sends signed-in Members from `/` to My Recipes, and a copy in
 * the browser cache would skip that.
 */
export const landingPageHeaders = () => ({
  "cache-control": "public, max-age=0, must-revalidate, s-maxage=86400",
})

export const legalPageHeaders = () => ({
  "cache-control": "public, max-age=3600, s-maxage=86400",
})
