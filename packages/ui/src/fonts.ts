/**
 * Preload links for the self-hosted fonts, for a route's `head().links`.
 * Same files as the `@font-face` rules in globals.css, so Vite gives both the
 * same hashed URL and the preload is the one the page uses.
 */
import bricolage from "@fontsource/bricolage-grotesque/files/bricolage-grotesque-latin-800-normal.woff2?url"
import caveat from "@fontsource/caveat/files/caveat-latin-700-normal.woff2?url"
import dmSerif from "@fontsource/dm-serif-display/files/dm-serif-display-latin-400-normal.woff2?url"
import figtree from "@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2?url"

const preload = (href: string) =>
  ({ rel: "preload", href, as: "font", type: "font/woff2", crossOrigin: "anonymous" }) as const

/** Figtree, DM Serif Display and the wordmark face: every page. */
export const fontPreloads = [preload(figtree), preload(dmSerif), preload(bricolage)]

/** Caveat, for the landing page's handwritten notes only. */
export const landingFontPreloads = [preload(caveat)]
