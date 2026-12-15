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

  // Curated default options (e.g. Japanese) are visible in Filter view even with 0 matching recipes
  await expect(dialog.getByRole("button", { name: "Japanese" })).toBeVisible()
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

test("Filter drawer shows curated defaults on an empty notebook and editor assigns facets", async ({
  page,
}) => {
  const suffix = crypto.randomUUID().slice(0, 6)
  await signInAsNewMember(page.request, `Amina ${suffix}`)

  // Even with 0 recipes, Filter drawer shows default curated options for each facet group
  await page.goto("/recipes")
  await page.getByRole("button", { name: /^Filters/ }).click()
  const dialog = page.getByRole("dialog", { name: "Filters" })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole("button", { name: "≤ 15 min" })).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Breakfast" })).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Pakistani" })).toBeVisible()
  await dialog.getByRole("button", { name: "Food Category" }).click()
  await expect(dialog.getByRole("button", { name: "Rice Dishes" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()

  // Create a recipe in the editor and assign Meal Type, Cuisine, and Food Category
  const title = `Sindhi Pulao ${suffix}`
  await page.goto("/recipes/new")
  await expect(page.getByText("Step 1 of 6")).toBeVisible()
  await page.getByLabel("Recipe name").fill(title)
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Step 2 of 6")).toBeVisible()
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Step 3 of 6")).toBeVisible()
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Step 4 of 6")).toBeVisible()
  const ingredientInput = page.getByLabel("Add an ingredient")
  await ingredientInput.fill("2 cups basmati rice")
  await ingredientInput.press("Enter")
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Step 5 of 6")).toBeVisible()
  await page.getByLabel("Describe the next step").fill("Simmer the rice with spices until tender.")
  await page.getByRole("button", { name: "Add step" }).click()
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Last step")).toBeVisible()

  // On Photo and tags screen, pick Meal Type, Cuisine, and Food Category
  await page.getByRole("button", { name: "Dinner", exact: true }).click()
  await page.getByRole("button", { name: "Pakistani", exact: true }).click()
  await page.getByRole("button", { name: "Rice Dishes", exact: true }).click()
  await expect(page.getByRole("button", { name: "Continue" })).toBeVisible()
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByRole("heading", { name: "Look it over" })).toBeVisible()

  // Review screen displays the selected facets in the Extras card
  const categories = page.getByRole("main").getByRole("list", { name: "Categories" })
  await expect(categories.getByText("Pakistani")).toBeVisible()
  await expect(categories.getByText("Dinner")).toBeVisible()
  await expect(categories.getByText("Rice Dishes")).toBeVisible()

  // Publish and verify filtering on My Recipes finds the recipe
  await page.getByRole("button", { name: "Publish privately" }).click()
  await expect(page).toHaveURL(/\/recipes\/[^/]+$/)

  await page.goto("/recipes")
  await page.getByRole("button", { name: /^Filters/ }).click()
  const filterDialog = page.getByRole("dialog", { name: "Filters" })
  await filterDialog.getByRole("button", { name: "Pakistani", exact: true }).click()
  await filterDialog.getByRole("button", { name: "Dinner", exact: true }).click()
  await filterDialog.getByRole("button", { name: "Food Category" }).click()
  await filterDialog.getByRole("button", { name: "Rice Dishes", exact: true }).click()
  await expect(filterDialog.getByRole("button", { name: "Show 1 recipe" })).toBeVisible()
  await filterDialog.getByRole("button", { name: "Show 1 recipe" }).click()
  await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible()
})
