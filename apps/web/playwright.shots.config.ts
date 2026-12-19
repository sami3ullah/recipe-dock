import { defineConfig, devices } from "@playwright/test"

/**
 * Dedicated Playwright config for `pnpm shots` — excluded from normal `pnpm e2e`
 * and CI shards via `testIgnore` in `playwright.config.ts`.
 */
const localPort = process.env["RECIPE_DOCK_PORT"] ?? "5173"
const isRemote = process.env["E2E_BASE_URL"] !== undefined
const baseURL = process.env["E2E_BASE_URL"] ?? `http://localhost:${localPort}`
const accessId = process.env["CF_ACCESS_CLIENT_ID"]
const accessSecret = process.env["CF_ACCESS_CLIENT_SECRET"]

export default defineConfig({
  testDir: "./e2e",
  testMatch: ["**/shots.spec.ts"],
  fullyParallel: true,
  retries: 0,
  ...(isRemote ? { timeout: 60_000, expect: { timeout: 15_000 } } : {}),
  reporter: "list",
  use: {
    baseURL,
    ...(accessId !== undefined && accessSecret !== undefined
      ? {
          extraHTTPHeaders: {
            "CF-Access-Client-Id": accessId,
            "CF-Access-Client-Secret": accessSecret,
          },
        }
      : {}),
  },
  ...(!isRemote
    ? {
        webServer: {
          command: "pnpm --filter @recipe-dock/infra dev",
          url: `${baseURL}/api/health`,
          reuseExistingServer: process.env["CI"] === undefined,
          timeout: 180_000,
        },
      }
    : {}),
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
})
