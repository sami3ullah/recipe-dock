import { expect, test } from "@playwright/test"

import { signInAsNewMember } from "./support.ts"

const tabs = [
  { name: "My Recipes", heading: "My Recipes", path: /\/recipes$/ },
  { name: "Favorites", heading: "Favorites", path: /\/favorites$/ },
  { name: "Groups", heading: "Groups", path: /\/groups$/ },
  { name: "Explore", heading: "Public Feed", path: /\/explore$/ },
] as const

test("a Member moves between the four tabs, and can start a recipe from each", async ({ page }) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  await page.goto("/recipes")
  const main = page.getByRole("navigation", { name: "Main" })

  for (const tab of tabs) {
    await main.getByRole("link", { name: tab.name }).click()

    await expect(page).toHaveURL(tab.path)
    await expect(page.getByRole("heading", { level: 1, name: tab.heading })).toBeVisible()
    await expect(main.getByRole("link", { name: tab.name })).toHaveAttribute("aria-current", "page")
    await expect(page.getByRole("link", { name: "Write a recipe" })).toBeVisible()
  }

  await page.getByRole("link", { name: "Write a recipe" }).click()
  await expect(page).toHaveURL(/\/recipes\/new$/)
})

test("the signed-in app is never indexed", async ({ page }) => {
  await signInAsNewMember(page.request, "Aisha Khan")

  const res = await page.goto("/recipes")

  expect(res?.headers()["x-robots-tag"]).toBe("noindex")
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex")
})
