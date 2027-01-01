import { type APIRequestContext, expect, test } from "@playwright/test"

import { reloadFresh } from "./helpers/index.ts"
import { signInAsNewMember } from "./support.ts"

/** Writes and publishes a Public Recipe through the API, returning its id. */
const publishPublicRecipe = async (request: APIRequestContext, title: string) => {
  const created = await request.post("/api/recipes", {
    data: {
      title,
      description: "Friday nights at Nani's.",
      yield: { count: 4, noun: "servings" },
      totalTime: 45,
      ingredientSections: [],
      ingredients: [
        {
          id: "ing-1",
          sectionId: null,
          quantity: { amount: 500, upTo: null },
          unit: "g",
          name: "chicken",
          note: "",
          optional: false,
          linkedRecipeId: null,
        },
      ],
      steps: [{ id: "step-1", text: "Brown the chicken in hot oil.", ingredients: [] }],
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

test("Members like, favorite and talk about a Recipe", async ({ page, browser }) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  const title = `Karahi ${crypto.randomUUID().slice(0, 8)}`
  const recipeId = await publishPublicRecipe(page.request, title)

  const bilal = await browser.newPage()
  await signInAsNewMember(bilal.request, "Bilal Ahmed")
  await bilal.goto(`/recipes/${recipeId}`)
  await expect(bilal.getByRole("heading", { level: 1, name: title })).toBeVisible()

  // Like and Favorite are toggles.
  const likeButton = bilal.getByRole("button", { name: /^Like/ })
  await likeButton.click()
  await expect(likeButton).toHaveAttribute("aria-pressed", "true")
  await expect(likeButton).toContainText("1")
  const favoriteButton = bilal.getByRole("button", { name: /Favorite/ })
  await favoriteButton.click()
  await expect(favoriteButton).toHaveAttribute("aria-pressed", "true")

  // A Comment with a little Markdown.
  const composer = bilal.getByLabel("Add a comment")
  await composer.fill("**So good!** Recipe I used: https://example.com/naan")
  await bilal.getByRole("button", { name: "Post" }).click()
  const thread = bilal.getByRole("list", { name: "Comments" })
  await expect(thread).toContainText("BA")
  await expect(thread.locator("strong", { hasText: "So good!" })).toBeVisible()
  const link = thread.getByRole("link", { name: "https://example.com/naan" })
  await expect(link).toHaveAttribute("target", "_blank")
  await expect(link).toHaveAttribute("rel", "nofollow ugc")
  await expect(composer).toHaveValue("")

  // The owner sees who liked, can't Like their own, and replies.
  await page.goto(`/recipes/${recipeId}`)
  await expect(page.getByRole("button", { name: /^Like/ })).toHaveCount(0)
  await page.getByRole("button", { name: "1 like" }).click()
  const likers = page.getByRole("dialog", { name: "Liked by" })
  await expect(likers.getByRole("link", { name: "Bilal Ahmed" })).toBeVisible()
  await likers.getByRole("button", { name: "Close" }).click()
  await page.getByRole("button", { name: "Reply" }).click()
  await page.getByLabel("Write a reply").fill("Thank you!")
  await page.getByRole("button", { name: "Post reply" }).click()
  await expect(page.getByRole("list", { name: "Replies" })).toContainText("Thank you!")

  // Bilal edits, then deletes his Comment; the reply keeps a placeholder above it.
  await reloadFresh(bilal)
  await bilal.getByRole("button", { name: "Edit" }).first().click()
  await bilal.getByLabel("Edit your comment").fill("So, so good!")
  await bilal.getByRole("button", { name: "Save" }).click()
  await expect(thread).toContainText("So, so good!")
  await expect(thread).toContainText("edited")
  await bilal.getByRole("button", { name: "Delete" }).first().click()
  await bilal.getByRole("button", { name: "Delete comment" }).click()
  await expect(thread).toContainText("Comment deleted")
  await expect(thread).toContainText("Thank you!")
  await expect(thread).not.toContainText("So, so good!")

  // The Favorite waits in Bilal's Favorites tab.
  await bilal.goto("/favorites")
  await expect(bilal.getByRole("link", { name: new RegExp(title) })).toBeVisible()
  await bilal.close()
})

test("a Draft shows no Likes, Favorites or Comments", async ({ page }) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  const created = await page.request.post("/api/recipes", {
    data: {
      title: "Half-written",
      description: "",
      yield: null,
      totalTime: null,
      ingredientSections: [],
      ingredients: [],
      steps: [],
    },
  })
  const body: unknown = await created.json()
  if (typeof body !== "object" || body === null || !("id" in body)) {
    throw new Error(`unexpected create response: ${JSON.stringify(body)}`)
  }

  await page.goto(`/recipes/${String(body.id)}`)

  await expect(page.getByRole("heading", { level: 1, name: "Half-written" })).toBeVisible()
  await expect(page.getByRole("button", { name: /Favorite/ })).toHaveCount(0)
  await expect(page.getByLabel("Add a comment")).toHaveCount(0)
})
