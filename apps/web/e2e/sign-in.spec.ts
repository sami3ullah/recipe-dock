import { expect, type Page, test } from "@playwright/test"

/** The local stack's default; deployed stages get it from the environment. */
const TEST_SIGNIN_SECRET = process.env["TEST_SIGNIN_SECRET"] ?? "local-test-signin-secret"

/**
 * Signs in exactly as Google would, through the test-only endpoint (real
 * Google cannot run in tests). The session cookie lands in the page's context.
 */
const signInAsNewMember = async (page: Page, name: string) => {
  const sub = `e2e-${crypto.randomUUID()}`
  const res = await page.request.post("/api/auth/test/sign-in", {
    headers: { "x-test-signin-secret": TEST_SIGNIN_SECRET },
    data: { sub, name, email: `${sub}@example.com` },
  })
  expect(res.ok()).toBe(true)
}

test("a Member signs in, lands on an empty My Recipes, and signs out", async ({ page }) => {
  await signInAsNewMember(page, "Aisha Khan")

  await page.goto("/")

  await expect(page).toHaveURL(/\/recipes$/)
  await expect(page.getByRole("heading", { name: "My Recipes" })).toBeVisible()
  await expect(page.getByText("No recipes yet.")).toBeVisible()
  await expect(page.getByText("Aisha Khan")).toBeVisible()

  await page.getByRole("button", { name: "Sign out" }).click()

  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible()
  await page.goto("/recipes")
  await expect(page).toHaveURL(/\/sign-in\?redirect=/)
})

test("a logged-out visit to an app route goes to sign-in", async ({ page }) => {
  await page.goto("/recipes")

  await expect(page).toHaveURL(/\/sign-in\?redirect=%2Frecipes/)
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible()
})
