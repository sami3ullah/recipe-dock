import { type APIRequestContext, expect, test } from "@playwright/test"

import { legal } from "../src/lib/legal.ts"
import { e2eOrigin, signInAsNewMember } from "./support.ts"

const TEST_SIGNIN_SECRET = process.env["TEST_SIGNIN_SECRET"] ?? "local-test-signin-secret"

/** Signs in with the local Moderator email configured in infra/alchemy.run.ts. */
const signInAsModerator = async (request: APIRequestContext) => {
  const payload = { sub: "e2e-moderator", name: "Mod", email: "moderator@example.com" }
  let res = await request.post("/api/auth/test/sign-in", {
    headers: { "x-test-signin-secret": TEST_SIGNIN_SECRET, origin: e2eOrigin },
    data: payload,
  })
  // If two parallel workers race to create the single Moderator account on a fresh DB, retry once.
  if (!res.ok()) {
    res = await request.post("/api/auth/test/sign-in", {
      headers: { "x-test-signin-secret": TEST_SIGNIN_SECRET, origin: e2eOrigin },
      data: payload,
    })
  }
  expect(res.ok()).toBe(true)
}

const publishPublicRecipe = async (request: APIRequestContext, title: string) => {
  const created = await request.post("/api/recipes", {
    data: {
      title,
      description: "A test public recipe.",
      yield: { count: 4, noun: "servings" },
      totalTime: 30,
      ingredientSections: [],
      ingredients: [
        {
          id: "ing-1",
          sectionId: null,
          quantity: { amount: 2, upTo: null },
          unit: "cup",
          name: "flour",
          note: "",
          optional: false,
          linkedRecipeId: null,
        },
      ],
      steps: [{ id: "step-1", text: "Mix and bake.", ingredients: [] }],
    },
  })
  expect(created.ok()).toBe(true)
  const recipe: unknown = await created.json()
  if (
    typeof recipe !== "object" ||
    recipe === null ||
    !("id" in recipe) ||
    !("version" in recipe)
  ) {
    throw new Error(`unexpected create response: ${JSON.stringify(recipe)}`)
  }
  const recipeId = String(recipe.id)
  const published = await request.post(`/api/recipes/${recipeId}/publish`, {
    data: { baseVersion: recipe.version, visibility: "public" },
  })
  expect(published.ok()).toBe(true)
  return recipeId
}

test("Reporting a Public Recipe, Moderator hide with reason, owner notice, and restore", async ({
  page,
  browser,
}) => {
  // Owner publishes a Public Recipe.
  await signInAsNewMember(page.request, "Aisha")
  const title = `Karahi ${crypto.randomUUID().slice(0, 8)}`
  const recipeId = await publishPublicRecipe(page.request, title)

  // Owner does not see a Report button on their own Recipe.
  await page.goto(`/recipes/${recipeId}`)
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible()
  await expect(page.getByRole("button", { name: "Report" })).toHaveCount(0)

  // Another Member opens the Public Recipe and reports it.
  const bilalCtx = await browser.newContext()
  const bilalPage = await bilalCtx.newPage()
  await signInAsNewMember(bilalCtx.request, "Bilal")
  await bilalPage.goto(`/recipes/${recipeId}`)
  await expect(bilalPage.getByRole("heading", { level: 1, name: title })).toBeVisible()

  await bilalPage.getByRole("button", { name: "Report" }).click()
  const sheet = bilalPage.getByRole("dialog", { name: "Report recipe" })
  await expect(sheet).toBeVisible()
  await sheet.getByLabel("Details (optional)").fill("Looks like spam")
  await sheet.getByRole("button", { name: "Send report" }).click()
  await expect(sheet).toContainText("Report sent")
  await sheet.getByRole("button", { name: "Done" }).click()

  // Reporting never hides anything automatically.
  await bilalPage.reload()
  await expect(bilalPage.getByRole("heading", { level: 1, name: title })).toBeVisible()

  // Moderator opens Settings -> Moderator queue and hides the Recipe with a reason.
  const modCtx = await browser.newContext()
  const modPage = await modCtx.newPage()
  await signInAsModerator(modCtx.request)
  await modPage.goto("/settings")
  await modPage.getByRole("link", { name: "Open Moderator queue" }).click()
  await expect(modPage.getByRole("heading", { level: 1, name: "Moderation queue" })).toBeVisible()

  const card = modPage.locator("li", { hasText: title }).first()
  await expect(card).toBeVisible()
  await card.getByRole("button", { name: "Hide" }).click()
  await card.getByLabel("Reason for hiding").fill("Promotional content")
  const hideDone = modPage.waitForResponse(
    (res) =>
      res.request().method() === "POST" && res.url().includes("/api/moderation/") && res.ok(),
  )
  await card.getByRole("button", { name: "Hide content" }).click()
  await hideDone

  // Recipe disappears for Bilal.
  await bilalPage.goto(`/recipes/${recipeId}`)
  await expect(bilalPage.getByRole("heading", { level: 1, name: title })).toHaveCount(0)

  // Owner still sees it with "Hidden by a Moderator: <reason>" and the contact address.
  await page.reload()
  const notice = page.getByRole("region", { name: "Moderation notice" })
  await expect(notice).toBeVisible({ timeout: 15_000 })
  await expect(notice).toContainText("Hidden by a Moderator: Promotional content")
  await expect(notice).toContainText(legal.contactEmail)

  // Moderator switches to All and restores the Recipe.
  await modPage.getByRole("button", { name: "All" }).click()
  const hiddenCard = modPage.locator("li", { hasText: title }).first()
  await expect(hiddenCard.getByRole("button", { name: "Restore" })).toBeVisible()
  await hiddenCard.getByRole("button", { name: "Restore" }).click()
  await expect(hiddenCard.getByRole("button", { name: "Restore" })).toHaveCount(0)

  // Recipe is visible to Bilal again.
  await bilalPage.goto(`/recipes/${recipeId}`)
  await expect(bilalPage.getByRole("heading", { level: 1, name: title })).toBeVisible()

  await bilalCtx.close()
  await modCtx.close()
})

test("Moderator hides a Comment (placeholder + reason for author) and suspends an account", async ({
  page,
  browser,
}) => {
  await signInAsNewMember(page.request, "Aisha")
  const title = `Pulao ${crypto.randomUUID().slice(0, 8)}`
  const recipeId = await publishPublicRecipe(page.request, title)

  // Bilal comments on Aisha's Public Recipe.
  const bilalCtx = await browser.newContext()
  const bilalPage = await bilalCtx.newPage()
  await signInAsNewMember(bilalCtx.request, "Bilal")
  const commentText = `Unkind remark ${crypto.randomUUID().slice(0, 6)}`
  expect(
    (
      await bilalCtx.request.post(`/api/recipes/${recipeId}/comments`, {
        data: { text: commentText, parentId: null },
      })
    ).ok(),
  ).toBe(true)

  // Aisha reports Bilal's Comment.
  await page.goto(`/recipes/${recipeId}`)
  const commentArticle = page.locator('article[id^="comment-"]', { hasText: commentText })
  await expect(commentArticle).toBeVisible()
  await commentArticle.getByRole("button", { name: "Report" }).click()
  const sheet = page.getByRole("dialog", { name: "Report comment" })
  await expect(sheet).toBeVisible()
  await sheet.getByRole("button", { name: "Send report" }).click()
  await expect(sheet).toContainText("Report sent")
  await sheet.getByRole("button", { name: "Done" }).click()

  // Moderator hides the Comment and then suspends Bilal.
  const modCtx = await browser.newContext()
  const modPage = await modCtx.newPage()
  await signInAsModerator(modCtx.request)
  await modPage.goto("/moderation")
  const card = modPage.locator("li", { hasText: commentText }).first()
  await expect(card).toBeVisible()
  await card.getByRole("button", { name: "Hide" }).click()
  await card.getByLabel("Reason for hiding").fill("Abusive language")
  const hideDone = modPage.waitForResponse(
    (res) =>
      res.request().method() === "POST" && res.url().includes("/api/moderation/") && res.ok(),
  )
  await card.getByRole("button", { name: "Hide content" }).click()
  await hideDone

  // Bilal sees the deleted placeholder and why.
  await bilalPage.goto(`/recipes/${recipeId}`)
  await expect(bilalPage.getByText("Comment deleted")).toBeVisible()
  await expect(bilalPage.getByText("Hidden by a Moderator: Abusive language")).toBeVisible()

  // Moderator suspends Bilal from the All tab.
  await modPage.getByRole("button", { name: "All" }).click()
  const allCard = modPage.locator("li", { hasText: commentText }).first()
  await allCard.getByRole("button", { name: "Suspend account" }).click()
  await allCard.getByLabel(/Reason for suspending/).fill("Repeated harassment")
  await allCard.getByRole("button", { name: "Suspend account" }).click()
  await expect(allCard).toContainText("Author suspended")

  // Suspended Member sees the reason and 30-day data download notice on sign-in / app load.
  await bilalPage.goto("/recipes")
  await expect(
    bilalPage.getByRole("heading", { level: 1, name: "Your account has been suspended" }),
  ).toBeVisible()
  await expect(bilalPage.getByText("Repeated harassment")).toBeVisible()
  await expect(bilalPage.getByText(/30 days from suspension/)).toBeVisible()

  await bilalCtx.close()
  await modCtx.close()
})
