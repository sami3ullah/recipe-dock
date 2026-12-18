import { type APIRequestContext, expect, test } from "@playwright/test"

import { signInAsNewMember } from "./support.ts"

/** Creates and publishes a 3-Step Recipe with Tips, Warnings and tagged Ingredients. */
const createCookableRecipe = async (request: APIRequestContext, title: string) => {
  const created = await request.post("/api/recipes", {
    data: {
      title,
      description: "A calm weeknight karahi.",
      yield: { count: 4, noun: "servings" },
      totalTime: 45,
      ingredientSections: [],
      ingredients: [
        {
          id: "ing-onion",
          sectionId: null,
          quantity: { amount: 2, upTo: null },
          unit: null,
          name: "red onions",
          note: "thinly sliced",
          optional: false,
          linkedRecipeId: null,
        },
        {
          id: "ing-oil",
          sectionId: null,
          quantity: { amount: 3, upTo: null },
          unit: "tbsp",
          name: "oil",
          note: "",
          optional: false,
          linkedRecipeId: null,
        },
        {
          id: "ing-chicken",
          sectionId: null,
          quantity: { amount: 500, upTo: null },
          unit: "g",
          name: "chicken",
          note: "",
          optional: false,
          linkedRecipeId: null,
        },
      ],
      tips: [
        { id: "rtip-advice", kind: "advice", text: "Warm the serving plates first." },
        { id: "rtip-warn", kind: "warning", text: "Do not crowd the pan." },
      ],
      steps: [
        {
          id: "step-1",
          text: "Chop the red onions finely and warm the oil.",
          ingredients: [
            { ingredientId: "ing-onion", amount: null },
            { ingredientId: "ing-oil", amount: null },
          ],
          tips: [
            { id: "s1-warn", kind: "warning", text: "Watch the hot oil so it does not spit." },
            { id: "s1-advice", kind: "advice", text: "A sharp knife keeps tears away." },
          ],
        },
        {
          id: "step-2",
          text: "Fry the chicken until deep golden.",
          ingredients: [{ ingredientId: "ing-chicken", amount: null }],
          tips: [{ id: "s2-warn", kind: "warning", text: "Never burn the garlic in step two." }],
        },
        {
          id: "step-3",
          text: "Serve immediately with warm naan.",
          ingredients: [],
          tips: [],
        },
      ],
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
  const published = await request.post(`/api/recipes/${String(recipe.id)}/publish`, {
    data: { baseVersion: recipe.version, visibility: "private" },
  })
  expect(published.ok()).toBe(true)
  return String(recipe.id)
}

test("Cook Mode journey: checklist, tutorial, tap zones, keys, basket, tips and finish", async ({
  page,
  isMobile,
}) => {
  await signInAsNewMember(page.request, "Sana Tariq")
  const title = `Karahi ${crypto.randomUUID().slice(0, 8)}`
  const recipeId = await createCookableRecipe(page.request, title)

  await page.goto(`/recipes/${recipeId}`)
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible()

  // Tick one Ingredient on the Recipe Overview; count updates and will carry into Cook Mode.
  await expect(page.getByText("0 of 3 ready")).toBeVisible()
  await page.getByRole("checkbox", { name: /red onions/ }).check()
  await expect(page.getByText("1 of 3 ready")).toBeVisible()

  // Start Cook Mode from the Cook Bar (mobile) or header CTA (desktop).
  await page.getByRole("button", { name: "Start cooking" }).click()

  const cookRoot = page.getByTestId("cook-mode")
  await expect(cookRoot).toBeVisible()
  // Dark by default, with a light option.
  await expect(cookRoot).toHaveAttribute("data-color-scheme", "dark")

  // First-time hands-on tutorial: 1) tap lower, 2) tap upper, 3) basket spotlight.
  const tutorial = page.getByRole("dialog", { name: "Cook Mode tutorial" })
  await expect(tutorial).toBeVisible()
  await tutorial.getByRole("button", { name: /Tap anywhere down here/ }).click()
  await expect(tutorial.getByRole("button", { name: /Tap up here to go back/ })).toBeVisible()
  await tutorial.getByRole("button", { name: /Tap up here to go back/ }).click()
  await expect(tutorial.getByRole("heading", { name: "Ingredients live here" })).toBeVisible()
  await tutorial.getByRole("button", { name: "Let's cook" }).click()
  await expect(tutorial).toBeHidden()

  // Intro card shows Recipe title, shared "1 of 3 Ingredients ready" and "Before you start" with Warnings first.
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible()
  await expect(page.getByRole("button", { name: /1 of 3 Ingredients ready/ })).toBeVisible()
  const beforeList = page.getByRole("list", { name: "Before you start" })
  await expect(beforeList.getByRole("listitem").first()).toContainText("Do not crowd the pan.")
  await expect(beforeList.getByRole("listitem").nth(1)).toContainText(
    "Warm the serving plates first.",
  )

  // Switch to light Cook Mode and back to dark.
  await page.getByRole("button", { name: "Switch to light Cook Mode" }).click()
  await expect(cookRoot).toHaveAttribute("data-color-scheme", "light")
  await page.getByRole("button", { name: "Switch to dark Cook Mode" }).click()
  await expect(cookRoot).toHaveAttribute("data-color-scheme", "dark")

  // Tap lower 60% advances to Step 1 (desktop also has side nav arrows + "In this Step" rail when ingredients exist).
  if (!isMobile) {
    await expect(page.getByTestId("cook-nav-next")).toBeVisible()
  }
  await page.getByTestId("tap-zone-next").click()
  await expect(page.getByTestId("cook-progress-label")).toHaveText("1 / 3")
  if (!isMobile) {
    await expect(page.getByRole("complementary", { name: "In this Step" })).toBeVisible()
  }
  await expect(page.getByTestId("cook-step-text")).toHaveText(
    "Chop the red onions finely and warm the oil.",
  )
  // Technique drawing matches Step 1 ("Chop" -> knife).
  await expect(cookRoot.locator('[data-technique="knife"]')).toBeVisible()

  // Step 1 Warning is inline; Advice is behind the bulb button outside the tap zones.
  await expect(page.getByText("Watch the hot oil so it does not spit.")).toBeVisible()
  await expect(page.getByText("A sharp knife keeps tears away.")).toBeHidden()
  await page.getByRole("button", { name: "Show tip for this Step" }).click()
  await expect(page.getByText("A sharp knife keeps tears away.")).toBeVisible()
  // Clicking the bulb did not advance the Step.
  await expect(page.getByTestId("cook-progress-label")).toHaveText("1 / 3")
  // Escape closes the advice panel first without leaving Cook Mode.
  await page.keyboard.press("Escape")
  await expect(page.getByText("A sharp knife keeps tears away.")).toBeHidden()
  await expect(cookRoot).toBeVisible()

  // Next Step peek ("Then") shows Step 2 text, never Step 2's Warning.
  const peek = page.getByTestId("cook-next-peek")
  await expect(peek).toContainText("Then")
  await expect(peek).toContainText("Fry the chicken until deep golden.")
  await expect(peek).not.toContainText("Never burn the garlic")

  // Basket badge counts Step 1's Ingredients (2), opens "This Step (2)" and "All (3)", shares ticks.
  await expect(page.getByTestId("basket-badge")).toHaveText("2")
  await page.getByRole("button", { name: "Ingredients (2 in this Step)" }).click()
  const basket = page.getByRole("dialog")
  await expect(basket.getByRole("tab", { name: "This Step (2)" })).toHaveAttribute(
    "aria-selected",
    "true",
  )
  await expect(basket.getByRole("tab", { name: "All (3)" })).toBeVisible()
  // Red onions already ticked from Overview!
  await expect(basket.getByRole("checkbox", { name: /red onions/ })).toBeChecked()
  // Tick oil inside the basket.
  await basket.getByRole("checkbox", { name: /oil/ }).check()
  await expect(basket.getByRole("checkbox", { name: /oil/ })).toBeChecked()
  // Switch to All (3) tab and see chicken too.
  await basket.getByRole("tab", { name: "All (3)" }).click()
  await expect(basket.getByRole("checkbox", { name: /chicken/ })).not.toBeChecked()
  await basket.getByRole("button", { name: "Back to Step 1" }).click()
  await expect(basket).toBeHidden()

  // Keyboard navigation: ArrowDown -> Step 2 ("Fry" -> pan), ArrowUp -> Step 1, Space -> Step 2.
  await page.keyboard.press("ArrowDown")
  await expect(page.getByTestId("cook-progress-label")).toHaveText("2 / 3")
  await expect(cookRoot.locator('[data-technique="pan"]')).toBeVisible()
  await page.keyboard.press("ArrowUp")
  await expect(page.getByTestId("cook-progress-label")).toHaveText("1 / 3")
  await page.keyboard.press("Space")
  await expect(page.getByTestId("cook-progress-label")).toHaveText("2 / 3")

  // Escape exits Cook Mode back to Overview with shared ticks and "Carry on from Step 2" + "Start over".
  await page.keyboard.press("Escape")
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible()
  await expect(page.getByText("2 of 3 ready")).toBeVisible()
  await expect(page.getByRole("button", { name: /Carry on from Step 2/ })).toBeVisible()
  await expect(page.getByRole("button", { name: "Start over" })).toBeVisible()

  // Enter on the Recipe Overview resumes Cook Mode at Step 2 (tutorial stays dismissed).
  await page.keyboard.press("Enter")
  await expect(page.getByTestId("cook-mode")).toBeVisible()
  await expect(page.getByTestId("cook-progress-label")).toHaveText("2 / 3")
  await expect(page.getByRole("dialog", { name: "Cook Mode tutorial" })).toBeHidden()

  // PageDown -> Step 3 ("Serve" -> plate, 0 ingredients -> desktop rail hides), tap upper 40% -> Step 2, PageDown -> Step 3, Space -> Finish.
  await page.keyboard.press("PageDown")
  await expect(page.getByTestId("cook-progress-label")).toHaveText("3 / 3")
  await expect(cookRoot.locator('[data-technique="plate"]')).toBeVisible()
  if (!isMobile) {
    await expect(page.getByRole("complementary", { name: "In this Step" })).toHaveCount(0)
  }
  await page.getByTestId("tap-zone-prev").click()
  await expect(page.getByTestId("cook-progress-label")).toHaveText("2 / 3")
  await page.keyboard.press("PageDown")
  await page.keyboard.press("Space")

  // Finish screen: "Bon appétit!" with "Back to the last Step" and "Back to the Recipe".
  await expect(page.getByRole("heading", { level: 1, name: "Bon appétit!" })).toBeVisible()
  await page.getByRole("button", { name: "Back to the last Step" }).click()
  await expect(page.getByTestId("cook-progress-label")).toHaveText("3 / 3")
  await page.keyboard.press("Space")
  await expect(page.getByRole("heading", { level: 1, name: "Bon appétit!" })).toBeVisible()
  await page.getByRole("button", { name: "Back to the Recipe" }).click()

  // Back on Overview, progress was reset so it offers a fresh start again.
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible()
  await expect(page.getByRole("button", { name: "Start cooking" })).toBeVisible()
})
