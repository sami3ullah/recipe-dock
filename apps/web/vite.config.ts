import tailwindcss from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Alchemy's Website.Vite adds its own Cloudflare Vite plugin at dev and build
// time. Do not add @cloudflare/vite-plugin here.
export default defineConfig({
  plugins: [tailwindcss(), tanstackStart(), viteReact()],
})
