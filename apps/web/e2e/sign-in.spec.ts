import { expect, test } from "@playwright/test"

import { signInAsNewMember } from "./support.ts"

test("a Member signs in, lands on an empty My Recipes, and signs out from Settings", async ({
  page,
}) => {
  await signInAsNewMember(page.request, "Aisha Khan")

  await page.goto("/")

  await expect(page).toHaveURL(/\/recipes$/)
  await expect(page.getByRole("heading", { name: "My Recipes" })).toBeVisible()
  await expect(page.getByText("Your notebook is empty.")).toBeVisible()

  await page.getByRole("link", { name: "Settings" }).click()
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible()
  await page.getByRole("button", { name: "Sign out" }).click()

  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole("button", { name: "Continue with Google" }).first()).toBeVisible()
  await page.goto("/recipes")
  await expect(page).toHaveURL(/\/sign-in\?redirect=/)
})

test("signing out wipes what the device holds, but keeps the light or dark choice", async ({
  page,
}) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  await page.goto("/settings")
  await page.getByRole("radio", { name: "Dark" }).check()
  await page.evaluate(async () => {
    localStorage.setItem("rd-cook-progress", "step 3")
    sessionStorage.setItem("rd-draft", "Karahi")
    const cache = await caches.open("rd-offline-recipes")
    await cache.put("/offline/karahi", new Response("Nani's Karahi"))
  })

  await page.getByRole("button", { name: "Sign out" }).click()
  await expect(page).toHaveURL(/\/$/)

  const left = await page.evaluate(async () => ({
    local: Object.keys(localStorage),
    session: sessionStorage.getItem("rd-draft"),
    caches: await caches.keys(),
  }))
  expect(left).toEqual({ local: ["rd-color-scheme"], session: null, caches: [] })
  await expect(page.locator("html")).toHaveAttribute("data-color-scheme", "dark")
})

test("a logged-out visit to an app route goes to sign-in", async ({ page }) => {
  await page.goto("/recipes")

  await expect(page).toHaveURL(/\/sign-in\?redirect=%2Frecipes/)
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible()
})
