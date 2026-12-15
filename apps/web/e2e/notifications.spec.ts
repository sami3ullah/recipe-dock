import { type APIRequestContext, expect, test } from "@playwright/test"

import { signInAsNewMember } from "./support.ts"

const publishPublicRecipe = async (request: APIRequestContext, title: string) => {
  const created = await request.post("/api/recipes", {
    data: {
      title,
      description: "Slow-cooked overnight.",
      yield: { count: 4, noun: "servings" },
      totalTime: 60,
      ingredientSections: [],
      ingredients: [
        {
          id: "ing-1",
          sectionId: null,
          quantity: { amount: 1, upTo: null },
          unit: "kg",
          name: "beef shank",
          note: "",
          optional: false,
          linkedRecipeId: null,
        },
      ],
      steps: [{ id: "step-1", text: "Simmer gently until tender.", ingredients: [] }],
    },
  })
  const recipe: unknown = await created.json()
  if (
    typeof recipe !== "object" ||
    recipe === null ||
    !("id" in recipe) ||
    !("version" in recipe)
  ) {
    throw new Error(`unexpected create response: ${JSON.stringify(recipe)}`)
  }
  const published = await request.post(`/api/recipes/${String(recipe.id)}/publish`, {
    data: { baseVersion: recipe.version, visibility: "public" },
  })
  expect(published.ok()).toBe(true)
  return String(recipe.id)
}

test("Bell shows unread count, collapses Likes, marks all read on tap, and opens the target", async ({
  page,
  browser,
}) => {
  await signInAsNewMember(page.request, "Amna")
  const title = `Nihari ${crypto.randomUUID().slice(0, 8)}`
  const recipeId = await publishPublicRecipe(page.request, title)

  const bilal = await browser.newContext()
  await signInAsNewMember(bilal.request, "Bilal")
  expect((await bilal.request.put(`/api/recipes/${recipeId}/like`)).ok()).toBe(true)
  expect(
    (
      await bilal.request.post(`/api/recipes/${recipeId}/comments`, {
        data: { text: "Smells amazing!", parentId: null },
      })
    ).ok(),
  ).toBe(true)

  const sana = await browser.newContext()
  await signInAsNewMember(sana.request, "Sana")
  expect((await sana.request.put(`/api/recipes/${recipeId}/like`)).ok()).toBe(true)

  await page.goto("/recipes")
  const badge = page.getByTestId("notification-badge").filter({ visible: true })
  await expect(badge).toHaveText("2")

  // Tapping the bell opens the list and marks all as read.
  const bell = page.getByRole("button", { name: /^Notifications/ }).filter({ visible: true })
  await bell.click()

  const sheet = page.getByRole("dialog", { name: "Notifications" })
  await expect(sheet).toBeVisible()
  await expect(sheet).toContainText(`Sana and 1 other liked ${title}`)
  await expect(sheet).toContainText(`Bilal commented on ${title}`)
  await expect(badge).toHaveCount(0)

  // Tapping a Notification opens the relevant spot.
  await sheet.getByRole("button", { name: new RegExp(`Bilal commented on ${title}`) }).click()
  await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}#comment-`))
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible()

  await bilal.close()
  await sana.close()
})

test("Toast appears on tab switch for arriving Notifications, swipe leaves unread, tap opens and marks read", async ({
  page,
  browser,
}) => {
  await signInAsNewMember(page.request, "Amna")
  const title = `Biryani ${crypto.randomUUID().slice(0, 8)}`
  const recipeId = await publishPublicRecipe(page.request, title)

  // Load baseline (0 unread).
  await page.goto("/recipes")
  await expect(page.getByRole("heading", { level: 1, name: "My Recipes" })).toBeVisible()

  const bilal = await browser.newContext()
  await signInAsNewMember(bilal.request, "Bilal")
  expect(
    (
      await bilal.request.post(`/api/recipes/${recipeId}/comments`, {
        data: { text: "First comment", parentId: null },
      })
    ).ok(),
  ).toBe(true)

  // Switching tabs checks for Notifications and shows a toast.
  await page
    .getByRole("navigation", { name: "Main" })
    .filter({ visible: true })
    .getByRole("link", { name: "Favorites" })
    .click()

  const toast = page.getByTestId("notification-toast")
  await expect(toast).toBeVisible()
  await expect(toast).toContainText(`Bilal commented on ${title}`)

  // Swiping the toast dismisses it while leaving the Notification unread.
  const box = await toast.boundingBox()
  if (box === null) throw new Error("toast has no bounding box")
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 5 })
  await page.mouse.up()

  await expect(toast).toHaveCount(0)
  const badge = page.getByTestId("notification-badge").filter({ visible: true })
  await expect(badge).toHaveText("1")

  // Another Notification arrives; tapping the toast opens it and marks it read.
  const sana = await browser.newContext()
  await signInAsNewMember(sana.request, "Sana")
  expect(
    (
      await sana.request.post(`/api/recipes/${recipeId}/comments`, {
        data: { text: "Second comment", parentId: null },
      })
    ).ok(),
  ).toBe(true)

  await page
    .getByRole("navigation", { name: "Main" })
    .filter({ visible: true })
    .getByRole("link", { name: "Groups" })
    .click()

  await expect(toast).toBeVisible()
  await expect(toast).toContainText(`Sana commented on ${title}`)
  await toast.click()

  await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}#comment-`))
  // Sana's was marked read on tap; Bilal's swiped Notification remains unread (1).
  await expect(badge).toHaveText("1")

  // No Notification toast in the editor.
  await page.goto("/recipes/new")
  await expect(page.getByTestId("notification-toast")).toHaveCount(0)

  await bilal.close()
  await sana.close()
})
