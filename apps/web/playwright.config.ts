import { defineConfig, devices } from "@playwright/test"

/**
 * Seam 3: a few end-to-end journeys.
 *
 * Locally (default) Playwright starts the stack with `pnpm dev` (Alchemy dev,
 * local D1) on port RECIPE_DOCK_PORT (default 5173; give each parallel worktree
 * its own). Against a deployed Preview or `dev`, set E2E_BASE_URL plus
 * TEST_SIGNIN_SECRET, and CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET to get
 * through Cloudflare Access.
 */
const localPort = process.env["RECIPE_DOCK_PORT"] ?? "5173"
const isRemote = process.env["E2E_BASE_URL"] !== undefined
const baseURL = process.env["E2E_BASE_URL"] ?? `http://localhost:${localPort}`
const accessId = process.env["CF_ACCESS_CLIENT_ID"]
const accessSecret = process.env["CF_ACCESS_CLIENT_SECRET"]
const configuredWorkers = process.env["PW_WORKERS"]
const workers =
  configuredWorkers !== undefined
    ? Number(configuredWorkers)
    : process.env["CI"] !== undefined
      ? 4
      : undefined

export default defineConfig({
  testDir: "./e2e",
  testIgnore: ["**/shots.spec.ts"],
  fullyParallel: true,
  ...(workers !== undefined ? { workers } : {}),
  forbidOnly: process.env["CI"] !== undefined,
  // Absorb Cloudflare Worker/D1 cold-start latency on remote preview runs while keeping local runs fast.
  ...(isRemote ? { timeout: 60_000, expect: { timeout: 15_000 } } : {}),
  retries: isRemote ? 2 : process.env["CI"] === undefined ? 0 : 1,
  reporter: process.env["CI"] === undefined ? "list" : [["github"], ["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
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
