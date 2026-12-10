import { expect, test } from "@playwright/test"

import { signInAsNewMember } from "./support.ts"

test.skip(
  process.env["E2E_BASE_URL"] !== undefined,
  "Import queue consumer and deterministic fake AiReader run in e2e-local only",
)

test("Check first walk, Review status card, quiet Your original link, and Publish Check 8", async ({
  page,
}) => {
  await signInAsNewMember(page.request, "Amina")
  await page.goto("/import?mode=text")

  const title = `Kheer ${crypto.randomUUID().slice(0, 6)}`
  // Local fallback reader marks lines containing '??' as uncertain and '[guess:time]' as guessed totalTime.
  await page
    .getByLabel("Recipe text")
    .fill(`${title}\n1 cup basmati rice??\n1 liter milk\n[guess:time]`)
  await page.getByRole("button", { name: "Import recipe" }).click()

  await expect(page).toHaveURL(/\/recipes$/)
  const draftLink = page.getByRole("link", { name: new RegExp(title) })
  await expect(draftLink).toBeVisible({ timeout: 20_000 })

  // Opening an imported Draft with marked spots starts "Check first" intro with the spot count.
  await draftLink.click()
  const intro = page.getByTestId("check-first-intro")
  await expect(intro).toBeVisible({ timeout: 10_000 })
  await expect(intro).toContainText("Check first")
  await expect(intro).toContainText("2 spots")
  await expect(intro.getByRole("button", { name: "Skip, I'll look it over myself" })).toBeVisible()

  await intro.getByRole("button", { name: "Start checking" }).click()

  // Spot 1 (uncertain): amber dot + "Not sure we read this right", "Your original" cut-out line, tappable "We read it as"
  const spot1 = page.getByTestId("check-first-spot")
  await expect(spot1).toBeVisible()
  await expect(spot1.getByTestId("marked-spot-badge")).toContainText("Not sure we read this right")
  await expect(spot1.getByTestId("spot-original-excerpt")).toContainText("1 cup basmati rice??")
  await expect(spot1).toContainText("We read it as")
  await expect(spot1.getByRole("button", { name: "Looks right" })).toBeVisible()

  // Tap value to edit -> button switches from "Looks right" to "Next"
  await spot1.getByTestId("spot-value-button").click()
  await spot1.getByLabel("We read it as").fill("1 cup aged basmati rice")
  await expect(spot1.getByRole("button", { name: "Next" })).toBeVisible()
  await spot1.getByRole("button", { name: "Next" }).click()

  // Spot 2 (guessed): "It doesn't say, so we made a guess" + "Our guess" -> quiet Skip
  const spot2 = page.getByTestId("check-first-spot")
  await expect(spot2).toContainText("It doesn't say, so we made a guess")
  await expect(spot2).toContainText("Our guess")
  await spot2.getByRole("button", { name: "Skip", exact: true }).click()

  // Ending screen shows "1 spot left for later"
  const done = page.getByTestId("check-first-done")
  await expect(done).toBeVisible()
  await expect(done).toContainText("1 spot left for later")
  await done.getByRole("button", { name: "Look it over" }).click()

  // Review shows status card with thumbnail, spots left, "See your original" and "Check next"
  const statusCard = page.getByTestId("import-status-card")
  await expect(statusCard).toBeVisible()
  await expect(statusCard.getByTestId("import-status-thumbnail")).toBeVisible()
  await expect(statusCard).toContainText("1 spot left")
  await expect(statusCard.getByRole("button", { name: "See your original" })).toBeVisible()
  await expect(statusCard.getByRole("button", { name: "Check next" })).toBeVisible()

  // Editor question screens show a quiet "Your original" link
  await page.getByRole("button", { name: "Edit" }).first().click()
  await expect(page.getByTestId("editor-original-link")).toHaveText("Your original")

  // Return to Review and click Publish -> Publish Check 8 opens "Does it match your original?" (no checkbox)
  await page.goto(page.url().replace(/screen=name/, "screen=review"))
  await page.getByRole("button", { name: /Publish privately/ }).click()

  const confirmDialog = page.getByRole("dialog", { name: "Does it match your original?" })
  await expect(confirmDialog).toBeVisible()
  await expect(confirmDialog.locator('input[type="checkbox"]')).toHaveCount(0)
  await expect(confirmDialog.getByRole("button", { name: "See my original" })).toBeVisible()
  await expect(confirmDialog.getByRole("button", { name: "Yes, publish" })).toBeVisible()

  // Offers open spots first -> jump into remaining spot and click "Looks right"
  await confirmDialog.getByRole("button", { name: /Check 1 open spot first/ }).click()
  await expect(page.getByTestId("check-first-spot")).toBeVisible()
  await page.getByRole("button", { name: "Looks right" }).click()
  await expect(page.getByTestId("check-first-done")).toContainText("All checked")
  await page.getByTestId("check-first-done").getByRole("button", { name: "Look it over" }).click()

  // Now Publish -> "Does it match your original?" -> "Yes, publish" publishes the Recipe!
  await page.getByRole("button", { name: /Publish privately/ }).click()
  const confirmAgain = page.getByRole("dialog", { name: "Does it match your original?" })
  await expect(confirmAgain).toBeVisible()
  await confirmAgain.getByRole("button", { name: "Yes, publish" }).click()

  await expect(page).toHaveURL(/\/recipes\/[^/]+$/)
  await expect(page.getByRole("heading", { name: title })).toBeVisible()
})

test("Several recipes from one Import show Found N recipes card, list separate Drafts, and link parts", async ({
  page,
}) => {
  await signInAsNewMember(page.request, "Bilal")
  await page.goto("/import?mode=text")

  const suffix = crypto.randomUUID().slice(0, 5)
  const mainTitle = `Flatbread Pizza ${suffix}`
  const sauceTitle = `Tomato Sauce ${suffix}`

  // Local fallback splits recipes on '---' and links ingredients mentioning another recipe's title.
  await page
    .getByLabel("Recipe text")
    .fill(`${mainTitle}\n${sauceTitle}\nmozzarella\n---\n${sauceTitle}\ncrushed tomatoes\ngarlic`)
  await page.getByRole("button", { name: "Import recipe" }).click()

  await expect(page).toHaveURL(/\/recipes$/)

  // Card reads "Found 2 recipes" and opens a list of separate Drafts sharing one Original.
  const multiCard = page.getByTestId("import-card").filter({ hasText: "Found 2 recipes" })
  await expect(multiCard).toBeVisible({ timeout: 20_000 })
  await multiCard.getByRole("button", { name: "Review 2 recipes" }).click()

  const listDialog = page.getByRole("dialog", { name: "Found 2 recipes" })
  await expect(listDialog).toBeVisible()
  await expect(listDialog.getByRole("link", { name: new RegExp(mainTitle) })).toBeVisible()
  await expect(listDialog.getByRole("link", { name: new RegExp(sauceTitle) })).toBeVisible()

  // Open the main dish Draft and verify it has the Original and auto-linked Tomato Sauce.
  await listDialog.getByRole("link", { name: new RegExp(mainTitle) }).click()
  await expect(page.getByTestId("original-panel")).toBeVisible({ timeout: 10_000 })
  await page.getByRole("button", { name: "Edit" }).nth(1).click()
  await expect(page.getByText(sauceTitle).first()).toBeVisible()
})
