import { expect, test } from "@playwright/test"

import { signInAsNewMember } from "./support.ts"

const tabs = [
  { name: "My Recipes", heading: "My Recipes", path: /\/recipes$/ },
  { name: "Favorites", heading: "Favorites", path: /\/favorites$/ },
  { name: "Groups", heading: "Groups", path: /\/groups$/ },
  { name: "Explore", heading: "Public Feed", path: /\/explore$/ },
] as const

test("a Member moves between the four tabs, and can start a recipe from each", async ({
  page,
  isMobile,
}) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  await page.goto("/recipes")
  const main = page.getByRole("navigation", { name: "Main" })

  for (const tab of tabs) {
    await main.getByRole("link", { name: tab.name }).click()

    await expect(page).toHaveURL(tab.path)
    await expect(page.getByRole("heading", { level: 1, name: tab.heading })).toBeVisible()
    await expect(main.getByRole("link", { name: tab.name })).toHaveAttribute("aria-current", "page")
    if (isMobile) {
      await expect(page.getByRole("button", { name: "Add recipe" })).toBeVisible()
    } else {
      await expect(page.getByRole("link", { name: "Write a recipe" })).toBeVisible()
    }
  }

  if (isMobile) {
    await page.getByRole("button", { name: "Add recipe" }).click()
    await page.getByRole("button", { name: /Write a recipe/ }).click()
  } else {
    await page.getByRole("link", { name: "Write a recipe" }).click()
  }
  await expect(page).toHaveURL(/\/recipes\/new$/)
})

test("mobile Add recipe FAB opens/closes menu, launches Import or Write, and hides on /import", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Mobile FAB is only rendered below the md breakpoint")
  await signInAsNewMember(page.request, "Zoya")
  await page.goto("/recipes")

  const fab = page.getByRole("button", { name: "Add recipe" })
  await expect(fab).toBeVisible()
  await fab.click()

  const importOption = page.getByRole("button", { name: /Import recipe/ })
  const writeOption = page.getByRole("button", { name: /Write a recipe/ })
  await expect(importOption).toBeVisible()
  await expect(writeOption).toBeVisible()

  // Escape closes the popover menu and restores trigger label.
  await page.keyboard.press("Escape")
  await expect(importOption).toBeHidden()
  await expect(fab).toBeVisible()

  // Choosing "Import recipe" opens the unified Import sheet.
  await fab.click()
  await importOption.click()
  const sheet = page.getByRole("dialog", { name: "Import a recipe" })
  await expect(sheet).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(sheet).toHaveCount(0)

  // Choosing "Write a recipe" navigates to the blank recipe editor.
  await fab.click()
  await writeOption.click()
  await expect(page).toHaveURL(/\/recipes\/new$/)

  // FAB is hidden on /import.
  await page.goto("/import")
  await expect(page.getByRole("heading", { level: 1, name: "Import a recipe" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Add recipe" })).toHaveCount(0)
})

test("the signed-in app is never indexed", async ({ page }) => {
  await signInAsNewMember(page.request, "Aisha Khan")

  const res = await page.goto("/recipes")

  expect(res?.headers()["x-robots-tag"]).toBe("noindex")
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex")
})
