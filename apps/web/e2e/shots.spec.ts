// Usage: pnpm shots (or RECIPE_DOCK_PORT=5285 pnpm shots) — saves desktop & mobile PNGs under apps/web/test-results/shots/.
import fs from "node:fs"
import path from "node:path"

import { type APIRequestContext, expect, type Page, test } from "@playwright/test"

import { signInAsNewMember } from "./support.ts"

const SHOTS_ROOT = path.resolve(import.meta.dirname, "..", "test-results", "shots")

const seedSampleRecipe = async (request: APIRequestContext, title: string): Promise<string> => {
  const created = await request.post("/api/recipes", {
    data: {
      title,
      description: "A fragrant weeknight karahi simmered with ripe tomatoes and toasted spices.",
      yield: { count: 4, noun: "servings" },
      totalTime: 45,
      prepMinutes: 15,
      cookMinutes: 30,
      mealTypes: ["Dinner"],
      cuisines: ["Pakistani"],
      foodCategories: ["Main Course"],
      tags: ["weeknight", "spicy"],
      ingredientSections: [],
      ingredients: [
        {
          id: "ing-1",
          sectionId: null,
          quantity: { amount: 500, upTo: null },
          unit: "g",
          name: "chicken thighs",
          note: "cut into bite-sized pieces",
          optional: false,
          linkedRecipeId: null,
        },
        {
          id: "ing-2",
          sectionId: null,
          quantity: { amount: 4, upTo: null },
          unit: null,
          name: "ripe tomatoes",
          note: "roughly chopped",
          optional: false,
          linkedRecipeId: null,
        },
        {
          id: "ing-3",
          sectionId: null,
          quantity: { amount: 1, upTo: null },
          unit: "tbsp",
          name: "ginger-garlic paste",
          note: "",
          optional: false,
          linkedRecipeId: null,
        },
      ],
      tips: [
        { id: "rtip-1", kind: "advice", text: "Use a wide heavy pan so tomatoes reduce fast." },
      ],
      steps: [
        {
          id: "step-1",
          text: "Sear the chicken with ginger-garlic paste over high heat for 6 minutes until golden.",
          ingredients: [
            { ingredientId: "ing-1", amount: null },
            { ingredientId: "ing-3", amount: null },
          ],
          tips: [
            { id: "stip-1", kind: "warning", text: "Keep the flame high so the pan stays dry." },
          ],
        },
        {
          id: "step-2",
          text: "Fold in the tomatoes and simmer 12 minutes until glossy and thick.",
          ingredients: [{ ingredientId: "ing-2", amount: null }],
          tips: [],
        },
      ],
    },
  })
  expect(created.ok()).toBe(true)
  const body: unknown = await created.json()
  if (typeof body !== "object" || body === null || !("id" in body) || !("version" in body)) {
    throw new Error(`unexpected create response: ${JSON.stringify(body)}`)
  }
  const recipeId = String(body.id)
  const published = await request.post(`/api/recipes/${recipeId}/publish`, {
    data: { baseVersion: body.version, visibility: "public" },
  })
  expect(published.ok()).toBe(true)
  return recipeId
}

const saveShot = async (
  page: Page,
  projectName: string,
  view: string,
  options?: { readonly fullPage?: boolean },
): Promise<void> => {
  const dir = path.join(SHOTS_ROOT, projectName)
  fs.mkdirSync(dir, { recursive: true })
  await page.screenshot({
    path: path.join(dir, `${view}.png`),
    fullPage: options?.fullPage ?? true,
    animations: "disabled",
  })
}

test("capture key rendered UI views", async ({ page, isMobile }, testInfo) => {
  const project = testInfo.project.name
  await signInAsNewMember(page.request, "Aisha Khan")
  const title = "Weeknight Chicken Karahi"
  const recipeId = await seedSampleRecipe(page.request, title)

  const favRes = await page.request.put(`/api/recipes/${recipeId}/favorite`)
  expect(favRes.ok()).toBe(true)

  const groupRes = await page.request.post("/api/groups", {
    data: { name: "Family Kitchen", description: "Recipes passed down at Sunday dinners." },
  })
  expect(groupRes.ok()).toBe(true)

  // 1. Recipes library
  await page.goto("/recipes")
  await expect(page.getByRole("heading", { level: 1, name: "My Recipes" })).toBeVisible()
  await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible()
  await saveShot(page, project, "recipes-library")

  // 2. Import sheet open (from Recipes library)
  if (isMobile) {
    await page.getByRole("button", { name: "Add recipe" }).click()
    await page.getByRole("button", { name: /Import recipe/ }).click()
  } else {
    await page.getByRole("button", { name: "Import" }).filter({ visible: true }).click()
  }
  const importDialog = page.getByRole("dialog", { name: "Import a recipe" })
  await expect(importDialog).toBeVisible()
  await expect(importDialog.getByRole("button", { name: /Choose PDF/ })).toBeVisible()
  await saveShot(page, project, "import-sheet", { fullPage: false })
  await page.keyboard.press("Escape")
  await expect(importDialog).toHaveCount(0)

  // 3. Recipe detail
  await page.goto(`/recipes/${recipeId}`)
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible()
  await saveShot(page, project, "recipe-detail")

  // 4. Cook mode (skip the one-time tutorial overlay so the cook step UI is captured)
  await page.evaluate(() => {
    window.localStorage.setItem("rd-cook-tutorial-seen", "1")
  })
  await page.getByRole("button", { name: "Start cooking" }).click()
  await expect(page.getByTestId("cook-mode")).toBeVisible()
  await page.keyboard.press("ArrowRight")
  await expect(page.getByText(/Sear the chicken/)).toBeVisible()
  await saveShot(page, project, "cook-mode", { fullPage: false })

  // 5. Favorites
  await page.goto("/favorites")
  await expect(page.getByRole("heading", { level: 1, name: "Favorites" })).toBeVisible()
  await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible()
  await saveShot(page, project, "favorites")

  // 6. Explore
  await page.goto("/explore")
  await expect(page.getByRole("heading", { level: 1, name: "Public Feed" })).toBeVisible()
  await saveShot(page, project, "explore")

  // 7. Groups
  await page.goto("/groups")
  await expect(page.getByRole("heading", { level: 1, name: "Groups" })).toBeVisible()
  await expect(page.getByText("Family Kitchen")).toBeVisible()
  await saveShot(page, project, "groups")

  // 8. Settings
  await page.goto("/settings")
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible()
  await saveShot(page, project, "settings")
})
