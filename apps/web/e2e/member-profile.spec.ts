import { expect, test } from "@playwright/test"

import { signInAsNewMember } from "./support.ts"

test("a Member views another Member's read-only profile", async ({
  page,
  playwright,
  baseURL,
  extraHTTPHeaders,
}) => {
  const other = await playwright.request.newContext({
    ...(baseURL === undefined ? {} : { baseURL }),
    ...(extraHTTPHeaders === undefined ? {} : { extraHTTPHeaders }),
  })
  const zainabId = await signInAsNewMember(other, "Zainab Ahmed")
  await other.patch("/api/me", { data: { country: "GB" } })
  await other.dispose()
  await signInAsNewMember(page.request, "Aisha Khan")

  await page.goto(`/members/${zainabId}`)

  await expect(page.getByRole("heading", { level: 1, name: "Zainab Ahmed" })).toBeVisible()
  await expect(page.getByText("United Kingdom")).toBeVisible()
  await expect(page.getByText("ZA", { exact: true })).toBeVisible()
  await expect(page.getByText("No recipes to show yet.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0)
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex")
})

test("a Member opens their own profile from Settings", async ({ page }) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  await page.goto("/settings")

  await page.getByRole("link", { name: "View your profile" }).click()

  await expect(page.getByRole("heading", { level: 1, name: "Aisha Khan" })).toBeVisible()
})

test("an unknown Member shows a gentle not-found message", async ({ page }) => {
  await signInAsNewMember(page.request, "Aisha Khan")

  await page.goto("/members/nobody")

  await expect(page.getByText("We couldn't find this member.")).toBeVisible()
})
