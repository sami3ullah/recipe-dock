import { type APIRequestContext, expect, test } from "@playwright/test"

import { signInAsNewMember } from "./support.ts"

const createRecipe = async (
  request: APIRequestContext,
  overrides: {
    readonly title: string
    readonly prepMinutes?: number | null
    readonly cookMinutes?: number | null
    readonly totalTime?: 15 | 30 | 45 | 60 | 120 | 180 | null
    readonly mealTypes?: ReadonlyArray<string>
    readonly cuisines?: ReadonlyArray<string>
    readonly foodCategories?: ReadonlyArray<string>
    readonly tags?: ReadonlyArray<string>
  },
) => {
  const res = await request.post("/api/recipes", {
    data: {
      title: overrides.title,
      description: "Test recipe",
      yield: { count: 4, noun: "servings" },
      totalTime: overrides.totalTime ?? null,
      prepMinutes: overrides.prepMinutes ?? null,
      cookMinutes: overrides.cookMinutes ?? null,
      ingredientSections: [],
      ingredients: [
        {
          id: "ing-1",
          sectionId: null,
          quantity: null,
          unit: null,
          name: "cumin",
          note: "",
          optional: false,
          linkedRecipeId: null,
        },
      ],
      steps: [{ id: "step-1", text: "Cook until ready.", ingredients: [] }],
      mealTypes: overrides.mealTypes ?? [],
      cuisines: overrides.cuisines ?? [],
      foodCategories: overrides.foodCategories ?? [],
      tags: overrides.tags ?? [],
    },
  })
  expect(res.ok()).toBe(true)
  return res.json()
}

test("My Recipes structured filters, Quick Filter bar, Calm Drawer, URL sync, and Edit Quick Bar", async ({
  page,
}) => {
  const suffix = crypto.randomUUID().slice(0, 6)
  await signInAsNewMember(page.request, `Zara ${suffix}`)

  const biryani = `Karachi Biryani ${suffix}`
  const karahi = `Quick Karahi ${suffix}`
  const pasta = `Cacio e Pepe ${suffix}`

  await createRecipe(page.request, {
    title: biryani,
    prepMinutes: 25,
    cookMinutes: 50,
    mealTypes: ["Lunch", "Dinner"],
    cuisines: ["Pakistani"],
    foodCategories: ["Rice Dishes"],
    tags: [`weekend-${suffix}`],
  })
  await createRecipe(page.request, {
    title: karahi,
    prepMinutes: 10,
    cookMinutes: 18,
    mealTypes: ["Dinner"],
    cuisines: ["Pakistani"],
    foodCategories: ["Main Course"],
    tags: [`spicy-${suffix}`],
  })
  await createRecipe(page.request, {
    title: pasta,
    prepMinutes: null,
    cookMinutes: 15,
    mealTypes: ["Lunch", "Dinner"],
    cuisines: ["Italian"],
    foodCategories: ["Pasta"],
  })

  await page.goto("/recipes")

  // Clean header without "N saved" count
  await expect(page.getByRole("heading", { name: "My Recipes", exact: true })).toBeVisible()
  await expect(page.getByText(/\d+ saved/)).toHaveCount(0)

  // All 3 recipes visible initially
  await expect(page.getByRole("link", { name: new RegExp(biryani) })).toBeVisible()
  await expect(page.getByRole("link", { name: new RegExp(karahi) })).toBeVisible()
  await expect(page.getByRole("link", { name: new RegExp(pasta) })).toBeVisible()

  // Default Quick Filter bar chips work (<= 15 min narrows to Cacio e Pepe)
  const quickBar = page.getByRole("region", { name: "Quick filters" })
  await quickBar.getByRole("button", { name: "≤ 15 min" }).click()
  await expect(page.getByRole("link", { name: new RegExp(pasta) })).toBeVisible()
  await expect(page.getByRole("link", { name: new RegExp(biryani) })).toBeHidden()
  await expect(page).toHaveURL(/maxTime=15/)

  // Reload preserves URL filter state
  await page.reload()
  await expect(page.getByRole("link", { name: new RegExp(pasta) })).toBeVisible()
  await expect(page.getByRole("link", { name: new RegExp(biryani) })).toBeHidden()

  // Clear all resets filters and URL
  await quickBar.getByRole("button", { name: "Clear all" }).click()
  await expect(page.getByRole("link", { name: new RegExp(biryani) })).toBeVisible()

  // Open Calm Drawer (Filters panel)
  await page.getByRole("button", { name: /^Filters/ }).click()
  const dialog = page.getByRole("dialog", { name: "Filters" })
  await expect(dialog).toBeVisible()

  // 0-recipe curated options (e.g. Japanese) are hidden in Filter view
  await expect(dialog.getByRole("button", { name: "Japanese" })).toHaveCount(0)
  await expect(dialog.getByRole("button", { name: "Pakistani" })).toBeVisible()

  // Select Cuisine = Pakistani -> live filters to 2 recipes, shows Show 2 recipes
  await dialog.getByRole("button", { name: "Pakistani" }).click()
  await expect(dialog.getByRole("button", { name: "Show 2 recipes" })).toBeVisible()

  // Close drawer via Escape key
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()

  // Distinct active unpinned pill appears in Quick Filter bar with Bookmark + Remove
  await expect(quickBar.getByRole("button", { name: "Save Pakistani to Quick Bar" })).toBeVisible()
  const pinSaved = page.waitForResponse(
    (res) =>
      res.url().includes("/api/quick-filters") && res.request().method() === "PUT" && res.ok(),
  )
  await quickBar.getByRole("button", { name: "Save Pakistani to Quick Bar" }).click()
  await pinSaved

  // After pinning, Pakistani is now a regular pinned chip in Quick Filter bar and persists across reload
  await expect(quickBar.getByRole("button", { name: "Pakistani", exact: true })).toBeVisible()
  await page.reload()
  await expect(quickBar.getByRole("button", { name: "Pakistani", exact: true })).toBeVisible()

  // Edit Quick Bar mode allows pinning 0-recipe curated option (Japanese) and Reset defaults
  await page.getByRole("button", { name: /^Filters/ }).click()
  await page.getByRole("button", { name: "Edit bar" }).click()
  const editDialog = page.getByRole("dialog")
  await expect(editDialog.getByRole("button", { name: "Japanese" })).toBeVisible()
  const japanesePinned = page.waitForResponse(
    (res) =>
      res.url().includes("/api/quick-filters") && res.request().method() === "PUT" && res.ok(),
  )
  await editDialog.getByRole("button", { name: "Japanese" }).click()
  await japanesePinned
  await expect(editDialog.getByRole("button", { name: "Remove Japanese" })).toBeVisible()

  const resetDone = page.waitForResponse(
    (res) =>
      res.url().includes("/api/quick-filters") && res.request().method() === "DELETE" && res.ok(),
  )
  await editDialog.getByRole("button", { name: "Reset defaults" }).click()
  await resetDone
  await expect(editDialog.getByRole("button", { name: "Remove Japanese" })).toHaveCount(0)
  await editDialog.getByRole("button", { name: "Close" }).click()
})
