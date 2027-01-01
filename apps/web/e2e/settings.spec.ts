import { expect, test } from "@playwright/test"

import { reloadFresh, waitForApiResponse } from "./helpers/index.ts"
import { signInAsNewMember } from "./support.ts"

test("a Member edits their display name and country in Settings, behind their avatar", async ({
  page,
}) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  await page.goto("/recipes")

  await page.getByRole("link", { name: "Settings" }).click()
  await page.getByLabel("Display name").fill("  Nani  ")
  await page.getByLabel("Country").selectOption({ label: "Pakistan" })
  await waitForApiResponse(page, { url: "/api/me", method: "PATCH" }, () =>
    page.getByRole("button", { name: "Save" }).click(),
  )
  await expect(page.getByText("Saved.")).toBeVisible()

  await reloadFresh(page)
  await expect(page.getByLabel("Display name")).toHaveValue("Nani")
  await expect(page.getByLabel("Country")).toHaveValue("PK")
})

test("a display name over 40 characters is refused with a message", async ({ page }) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  await page.goto("/settings")

  await page.getByLabel("Display name").fill("a".repeat(41))
  await page.getByRole("button", { name: "Save" }).click()

  await expect(page.getByText("Use 1 to 40 characters.")).toBeVisible()
})

test("the colour scheme follows the device until the Member picks one", async ({ page }) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  await page.goto("/settings")

  await expect(page.getByRole("radio", { name: "Same as device" })).toBeChecked()
  await expect(page.locator("html")).toHaveAttribute("data-color-scheme", "system")

  await page.getByRole("radio", { name: "Dark" }).check()
  await expect(page.locator("html")).toHaveAttribute("data-color-scheme", "dark")

  await reloadFresh(page)
  await expect(page.locator("html")).toHaveAttribute("data-color-scheme", "dark")
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked()
})

test("Settings links to the Privacy Policy, Terms and Legal notice", async ({ page }) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  await page.goto("/settings")

  const main = page.getByRole("main")
  await expect(main.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute(
    "href",
    "/privacy",
  )
  await expect(main.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms")
  await expect(main.getByRole("link", { name: "Legal notice" })).toHaveAttribute(
    "href",
    "/legal-notice",
  )
})
