import tailwindcss from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { VitePWA } from "vite-plugin-pwa"

import { pwaManifest } from "./pwa-manifest.ts"

// Alchemy's Website.Vite adds its own Cloudflare Vite plugin at dev and build
// time. Do not add @cloudflare/vite-plugin here.
export default defineConfig({
  plugins: [
    tailwindcss(),
    tanstackStart(),
    viteReact(),
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "autoUpdate",
      injectRegister: false,
      manifest: pwaManifest,
      injectManifest: {
        globPatterns: ["**/*.{js,css,html,woff2,svg,png,ico,webmanifest}"],
      },
      devOptions: {
        enabled: true,
        type: "module",
      },
    }),
  ],
})
