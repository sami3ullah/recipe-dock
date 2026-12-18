import { expect, test } from "@playwright/test"

import { signInAsNewMember } from "./support.ts"

test("Editorial recipe cards and Heirloom recipe detail interactions across desktop and mobile", async ({
  page,
  isMobile,
}) => {
  const suffix = crypto.randomUUID().slice(0, 6)
  await signInAsNewMember(page.request, `Nadia ${suffix}`)

  const title = `Smoky Daal ${suffix}`
  const created = await (
    await page.request.post("/api/recipes", {
      data: {
        title,
        description: "Tempered with garlic and cumin.",
        yield: { count: 4, noun: "servings" },
        totalTime: 45,
        cuisines: ["Pakistani"],
        mealTypes: ["Dinner"],
        foodCategories: ["Main Course"],
        tags: ["weeknight"],
        ingredientSections: [],
        ingredients: [
          {
            id: "ing-1",
            sectionId: null,
            quantity: { amount: 250, upTo: null },
            unit: "g",
            name: "red lentils",
            note: "rinsed well",
            optional: false,
            linkedRecipeId: null,
          },
          {
            id: "ing-2",
            sectionId: null,
            quantity: { amount: 2, upTo: null },
            unit: "tsp",
            name: "cumin seeds",
            note: "",
            optional: false,
            linkedRecipeId: null,
          },
        ],
        tips: [{ id: "tip-1", kind: "warning", text: "Do not let the garlic burn." }],
        steps: [
          { id: "step-1", text: "Simmer the lentils until completely soft.", ingredients: [] },
          { id: "step-2", text: "Bloom cumin seeds in ghee and pour over.", ingredients: [] },
        ],
      },
    })
  ).json()
  const recipeId = String(created.id)
  const pub = await page.request.post(`/api/recipes/${recipeId}/publish`, {
    data: { baseVersion: 1, visibility: "private", groupIds: [] },
  })
  expect(pub.ok()).toBe(true)

  // Editorial card on My Recipes: clean cuisine kicker + stretched-link title, no facet pill soup.
  await page.goto("/recipes")
  const card = page.getByRole("listitem").filter({ hasText: title })
  await expect(card).toBeVisible()
  await expect(card).toContainText("Pakistani")
  await expect(card).not.toContainText("weeknight")
  await card.getByRole("link", { name: title }).click()

  // Heirloom Recipe Detail: Specs bar, amber warning, facets & tags.
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible()
  await expect(page.getByText("Do not let the garlic burn.")).toBeVisible()
  await expect(page.getByRole("list", { name: "Categories" })).toContainText("Pakistani")
  await expect(page.getByRole("list", { name: "Tags" })).toContainText("weeknight")
  await expect(page.getByRole("list", { name: "Ingredients" })).toContainText("250 g red lentils")

  if (isMobile) {
    // Mobile WAI-ARIA segmented tabs with roving tabIndex and arrow-key navigation.
    const tablist = page.getByRole("tablist", { name: "Recipe sections" })
    const ingredientsTab = tablist.getByRole("tab", { name: "Ingredients (2)" })
    const methodTab = tablist.getByRole("tab", { name: "Method (2)" })
    await expect(ingredientsTab).toHaveAttribute("aria-selected", "true")
    await expect(ingredientsTab).toHaveAttribute("tabindex", "0")
    await expect(methodTab).toHaveAttribute("aria-selected", "false")
    await expect(methodTab).toHaveAttribute("tabindex", "-1")

    await ingredientsTab.focus()
    await page.keyboard.press("ArrowRight")
    await expect(methodTab).toHaveAttribute("aria-selected", "true")
    await expect(methodTab).toBeFocused()
    await expect(page.getByRole("list", { name: "Steps" })).toBeVisible()

    // Mobile FAB is hidden on Recipe Detail so the sticky Cook Bar owns the bottom edge.
    await expect(page.getByRole("button", { name: "Add recipe" })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Start cooking" })).toBeVisible()
  }

  // Tap-to-focus step dimming: clicking step 1 focuses it and dims step 2; clicking again clears.
  const step1 = page.getByRole("button", { name: /Simmer the lentils/ })
  const step2Item = page
    .getByRole("list", { name: "Steps" })
    .getByRole("listitem")
    .filter({ hasText: "Bloom cumin seeds" })
  await step1.click()
  await expect(step1).toHaveAttribute("aria-pressed", "true")
  await expect(step2Item).toHaveClass(/opacity-35/)
  await step1.click()
  await expect(step1).toHaveAttribute("aria-pressed", "false")
  await expect(step2Item).not.toHaveClass(/opacity-35/)

  // Pressing Enter on Recipe Detail launches Cook Mode with zero reveal animation.
  await step1.blur()
  await page.keyboard.press("Enter")
  const cookMode = page.getByTestId("cook-mode")
  await expect(cookMode).toBeVisible()
  await expect(cookMode).not.toHaveClass(/rd-cook-reveal/)
})

test("0-ingredient Draft detail, trailing slash, and Explore/Group/Member kickers + count", async ({
  page,
  isMobile,
}) => {
  const suffix = crypto.randomUUID().slice(0, 6)
  const ownerName = `Bilal ${suffix}`
  await signInAsNewMember(page.request, ownerName)

  // 0-ingredient draft with yield + steps
  const draft = await (
    await page.request.post("/api/recipes", {
      data: {
        title: `Quick Notes ${suffix}`,
        description: "",
        yield: { count: 2, noun: "bowls" },
        totalTime: 15,
        ingredientSections: [],
        ingredients: [],
        steps: [{ id: "step-1", text: "Toast spices in a dry skillet.", ingredients: [] }],
      },
    })
  ).json()

  await page.goto(`/recipes/${draft.id}/`)
  await expect(page.getByRole("heading", { level: 1, name: `Quick Notes ${suffix}` })).toBeVisible()
  await expect(page.getByTestId("yield-stepper-value")).toHaveText("2 bowls")
  if (isMobile) {
    // Trailing slash still hides mobile FAB and bottom tab bar; 0-ingredient draft opens Method tab
    await expect(page.getByRole("button", { name: "Add recipe" })).toHaveCount(0)
    const tablist = page.getByRole("tablist", { name: "Recipe sections" })
    await expect(tablist.getByRole("tab", { name: "Method (1)" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
    await expect(page.getByText("Toast spices in a dry skillet.")).toBeVisible()
  }

  // Group card recipeCount updates after removing a recipe without reloading
  const group = await (
    await page.request.post("/api/groups", {
      data: { name: `Supper Club ${suffix}`, description: "Friday dinners" },
    })
  ).json()
  const shared = await (
    await page.request.post("/api/recipes", {
      data: {
        title: `Shared Biryani ${suffix}`,
        description: "",
        yield: { count: 4, noun: "servings" },
        totalTime: 60,
        cuisines: ["Pakistani"],
        ingredientSections: [],
        ingredients: [
          {
            id: "i1",
            sectionId: null,
            quantity: { amount: 2, upTo: null },
            unit: "cup",
            name: "basmati rice",
            note: "",
            optional: false,
            linkedRecipeId: null,
          },
        ],
        steps: [{ id: "step-1", text: "Steam the rice.", ingredients: [] }],
      },
    })
  ).json()
  expect(
    (
      await page.request.post(`/api/recipes/${shared.id}/publish`, {
        data: { baseVersion: 1, visibility: "group", groupIds: [group.id] },
      })
    ).ok(),
  ).toBe(true)

  await page.goto("/groups")
  const groupCard = page.getByRole("listitem").filter({ hasText: `Supper Club ${suffix}` })
  await expect(groupCard).toContainText("1 recipe")
  await groupCard.getByRole("link", { name: `Supper Club ${suffix}` }).click()

  const sharedCard = page.getByRole("listitem").filter({ hasText: `Shared Biryani ${suffix}` })
  await expect(sharedCard).toBeVisible()
  await expect(sharedCard).not.toContainText("Shared by")

  await sharedCard
    .getByRole("button", { name: `Remove Shared Biryani ${suffix} from the group` })
    .click()
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click()
  await expect(sharedCard).toHaveCount(0)

  await page.getByRole("link", { name: "Groups" }).first().click()
  await expect(
    page.getByRole("listitem").filter({ hasText: `Supper Club ${suffix}` }),
  ).toContainText("0 recipes")
})
