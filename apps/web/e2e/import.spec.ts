import { expect, test } from "@playwright/test"

import { signInAsNewMember } from "./support.ts"

test.skip(
  process.env["E2E_BASE_URL"] !== undefined,
  "Import queue consumer and deterministic fake AiReader run in e2e-local only",
)

/** Tiny valid 1x1 PNG so the browser can decode, resize to JPEG, and upload to R2. */
const ONE_PX_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
)

test("Import button opens chooser, pastes text into a Draft, and shows Original beside the editor", async ({
  page,
  isMobile,
}) => {
  await signInAsNewMember(page.request, "Nani")
  await page.goto("/recipes")

  // Open the unified Import sheet via the mobile "+ Add recipe" FAB or desktop sidebar "Import" button.
  if (isMobile) {
    await page.getByRole("button", { name: "Add recipe" }).click()
    await page.getByRole("button", { name: /Import recipe/ }).click()
  } else {
    const importButton = page.getByRole("button", { name: "Import" }).filter({ visible: true })
    await expect(importButton).toBeVisible()
    await importButton.click()
  }

  const sheet = page.getByRole("dialog", { name: "Import a recipe" })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole("button", { name: /Take photo/ })).toBeVisible()
  await expect(sheet.getByRole("button", { name: /Choose library/ })).toBeVisible()
  await sheet.getByRole("tab", { name: /Paste text/ }).click()

  const uniqueTitle = `Nani Daal ${crypto.randomUUID().slice(0, 6)}`
  await sheet.getByLabel("Recipe text").fill(`${uniqueTitle}\n1 cup red lentils\n2 tsp cumin`)
  await sheet.getByRole("button", { name: "Import recipe" }).click()

  await expect(sheet).toHaveCount(0)
  await expect(page).toHaveURL(/\/recipes$/)

  // The background queue finishes the Import and turns it into a Draft on My Recipes.
  const draftLink = page.getByRole("link", { name: new RegExp(uniqueTitle) })
  await expect(draftLink).toBeVisible({ timeout: 20_000 })
  await expect(draftLink).toContainText("Draft")

  // An Import-done Notification is also delivered to the bell.
  const bell = page.getByRole("button", { name: /^Notifications/ }).filter({ visible: true })
  await bell.click()
  const notificationsSheet = page.getByRole("dialog", { name: "Notifications" })
  await expect(notificationsSheet).toContainText(uniqueTitle)
  await page.keyboard.press("Escape")
  await expect(notificationsSheet).toHaveCount(0)

  // Open the imported Draft: Original panel is shown beside the editor (side panel on desktop, below on phone).
  await draftLink.click()
  const originalPanel = page.getByTestId("original-panel")
  await expect(originalPanel).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTestId("original-text")).toContainText(uniqueTitle)

  // "Import again" starts a fresh Import and returns to My Recipes.
  await originalPanel.getByRole("button", { name: "Import again" }).click()
  await expect(page).toHaveURL(/\/recipes$/)

  // Go back to the Draft and delete the Original.
  await page
    .getByRole("link", { name: new RegExp(uniqueTitle) })
    .first()
    .click()
  await expect(originalPanel).toBeVisible({ timeout: 10_000 })
  await originalPanel.getByRole("button", { name: "Delete" }).click()
  await page.getByRole("button", { name: "Delete original" }).click()
  await expect(originalPanel).toHaveCount(0)
})

test("Import photos supports reordering, removing, resizing, uploading to R2, and tap-to-zoom Original", async ({
  page,
}) => {
  await signInAsNewMember(page.request, "Tariq")
  await page.goto("/import?mode=photos")

  // Upload two photos, reorder them, then remove the second.
  const fileInput = page.locator('input[type="file"][aria-label="Choose photos"]')
  await fileInput.setInputFiles([
    { name: "page-a.png", mimeType: "image/png", buffer: ONE_PX_PNG },
    { name: "page-b.png", mimeType: "image/png", buffer: ONE_PX_PNG },
  ])

  const list = page.getByRole("list", { name: "Selected photos" })
  await expect(list.locator("li")).toHaveCount(2)
  await expect(list.locator("li").nth(0)).toContainText("page-a.png")
  await expect(list.locator("li").nth(1)).toContainText("page-b.png")

  // Move page 2 up so page-b becomes Page 1.
  await page.getByRole("button", { name: "Move page 2 up" }).click()
  await expect(list.locator("li").nth(0)).toContainText("page-b.png")
  await expect(list.locator("li").nth(1)).toContainText("page-a.png")

  // Remove Page 2 (page-a.png).
  await page.getByRole("button", { name: "Remove page 2" }).click()
  await expect(list.locator("li")).toHaveCount(1)
  await expect(list.locator("li").nth(0)).toContainText("page-b.png")

  // Submit: resizes to JPEG, uploads to R2, creates Import, and lands on My Recipes.
  await page.getByRole("button", { name: "Import recipe" }).click()
  await expect(page).toHaveURL(/\/recipes$/)

  const draftLink = page.getByRole("link", { name: /Imported photo recipe/ })
  await expect(draftLink).toBeVisible({ timeout: 20_000 })
  await draftLink.click()

  // Tap-to-zoom on the Original photo.
  const photo = page.getByTestId("original-photo").first()
  await expect(photo).toBeVisible({ timeout: 10_000 })
  await expect(photo).toHaveAttribute("data-zoomed", "false")
  await photo.click()
  await expect(photo).toHaveAttribute("data-zoomed", "true")
  await photo.click()
  await expect(photo).toHaveAttribute("data-zoomed", "false")
})

test("Android share target prefills pasted text on /import", async ({ page }) => {
  await signInAsNewMember(page.request, "Sana")
  await page.goto("/import?title=Grandma+Chai&text=Boil+water+with+cardamom+and+tea+leaves")
  await expect(page.getByLabel("Recipe text")).toHaveValue(
    "Grandma Chai\n\nBoil water with cardamom and tea leaves",
  )
})

test("Not-a-recipe card offers Type it myself which opens an empty Draft with the Original", async ({
  page,
}) => {
  await signInAsNewMember(page.request, "Farah")
  await page.goto("/import?mode=text")
  await page.getByLabel("Recipe text").fill("Grocery receipt: not a recipe")
  await page.getByRole("button", { name: "Import recipe" }).click()

  await expect(page).toHaveURL(/\/recipes$/)
  const card = page.getByTestId("import-card")
  await expect(card).toContainText("This doesn't look like a recipe", { timeout: 20_000 })
  await card.getByRole("button", { name: "Type it myself" }).click()

  await expect(page).toHaveURL(/\/recipes\/.+\/edit/)
  await expect(page.getByTestId("original-text")).toContainText("Grocery receipt: not a recipe")
})
