import type { ManifestOptions } from "vite-plugin-pwa"

/**
 * Shared PWA web app manifest used by `vite-plugin-pwa` in `vite.config.ts`.
 * `test/share-target-manifest.test.ts` asserts `public/manifest.webmanifest`
 * matches this object so `share_target` and icon config can never drift.
 */
export const pwaManifest = {
  name: "Recipe Dock",
  short_name: "Recipe Dock",
  description: "Keep, polish, follow and share family recipes, even offline.",
  start_url: "/recipes",
  scope: "/",
  display: "standalone",
  background_color: "#FBF7F1",
  theme_color: "#C2491D",
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
  ],
  share_target: {
    action: "/import",
    method: "POST",
    enctype: "multipart/form-data",
    params: {
      title: "title",
      text: "text",
      url: "url",
      files: [
        {
          name: "photos",
          accept: ["image/*", "application/pdf", ".pdf"],
        },
      ],
    },
  },
} as const satisfies Partial<ManifestOptions>
