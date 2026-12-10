import { type APIRequestContext, expect, test } from "@playwright/test"

import { isPhone, signInAsNewMember } from "./support.ts"

const createRecipe = async (
  request: APIRequestContext,
  data: Record<string, unknown>,
): Promise<string> => {
  const created = await request.post("/api/recipes", { data })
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

test("Scaling, Linked Recipe yield note, and Timers across Overview and Cook Mode", async ({
  page,
}) => {
  await signInAsNewMember(page.request, "Nadia Khan")
  const suffix = crypto.randomUUID().slice(0, 8)
  const chutneyTitle = `Green Chutney ${suffix}`
  const mainTitle = `Spiced Sandwiches ${suffix}`

  const chutneyId = await createRecipe(page.request, {
    title: chutneyTitle,
    description: "Bright coriander chutney.",
    yield: { count: 2, noun: "jars" },
    totalTime: 15,
    ingredientSections: [],
    ingredients: [
      {
        id: "ch-lemon",
        sectionId: null,
        quantity: { amount: 1.5, upTo: null },
        unit: "tbsp",
        name: "lemon juice",
        note: "",
        optional: false,
        linkedRecipeId: null,
      },
    ],
    tips: [],
    steps: [
      {
        id: "ch-step-1",
        text: "Blend everything until smooth.",
        ingredients: [{ ingredientId: "ch-lemon", amount: null }],
        tips: [],
      },
    ],
  })

  const recipeId = await createRecipe(page.request, {
    title: mainTitle,
    description: "Toasted spiced paneer sandwiches.",
    yield: { count: 4, noun: "sandwiches" },
    totalTime: 30,
    ingredientSections: [],
    ingredients: [
      {
        id: "ing-butter",
        sectionId: null,
        quantity: { amount: 1.75, upTo: null },
        unit: "tbsp",
        name: "butter",
        note: "",
        optional: false,
        linkedRecipeId: null,
      },
      {
        id: "ing-cumin",
        sectionId: null,
        quantity: { amount: 1.5, upTo: 2 },
        unit: "tsp",
        name: "cumin",
        note: "",
        optional: false,
        linkedRecipeId: null,
      },
      {
        id: "ing-paneer",
        sectionId: null,
        quantity: { amount: 200, upTo: null },
        unit: "g",
        name: "paneer",
        note: "",
        optional: false,
        linkedRecipeId: null,
      },
      {
        id: "ing-salt",
        sectionId: null,
        quantity: { amount: 1, upTo: null },
        unit: "pinch",
        name: "salt",
        note: "",
        optional: false,
        linkedRecipeId: null,
      },
      {
        id: "ing-chutney",
        sectionId: null,
        quantity: { amount: 4, upTo: null },
        unit: "tbsp",
        name: "green chutney",
        note: "",
        optional: false,
        linkedRecipeId: chutneyId,
      },
    ],
    tips: [],
    steps: [
      {
        id: "step-1",
        text: "Toast the bread for 2 min and let rest for 5 min.",
        ingredients: [{ ingredientId: "ing-butter", amount: null }],
        tips: [],
      },
      {
        id: "step-2",
        text: "Simmer the paneer gently for 12-18 min until thick.",
        ingredients: [{ ingredientId: "ing-paneer", amount: null }],
        tips: [],
      },
      {
        id: "step-3",
        text: "Bake for 20 min and cool for 10 min.",
        ingredients: [],
        tips: [],
        disabledTimers: [1],
      },
    ],
  })

  // Skip Cook Mode tutorial so we go straight to testing scaling and Timers.
  await page.addInitScript(() => {
    localStorage.setItem("rd-cook-tutorial-seen", "1")
  })

  await page.goto(`/recipes/${recipeId}`)
  await expect(page.getByRole("heading", { level: 1, name: mainTitle })).toBeVisible()

  // Quantity display: fraction-first with bracketed decimal, plain metric, ranges.
  await expect(page.getByText(/1¾\s*\(1\.75\)\s*tbsp\s*butter/)).toBeVisible()
  await expect(page.getByText(/1½-2\s*\(1\.5-2\)\s*tsp\s*cumin/)).toBeVisible()
  await expect(page.getByText("200 g paneer")).toBeVisible()

  // Scale Yield from 4 sandwiches -> 6 sandwiches on the Overview.
  await expect(page.getByTestId("yield-stepper-value")).toHaveText("4 sandwiches")
  await page.getByRole("button", { name: "Increase yield" }).click()
  await page.getByRole("button", { name: "Increase yield" }).click()
  await expect(page.getByTestId("yield-stepper-value")).toHaveText("6 sandwiches")
  await expect(page.getByRole("button", { name: "Reset to 4" })).toBeVisible()
  await expect(page.getByTestId("scaled-for-line")).toHaveText("For 6 sandwiches · Recipe makes 4")

  // Scaled metric updates (200 * 6/4 = 300), pinch does not scale.
  await expect(page.getByText("300 g paneer")).toBeVisible()
  await expect(page.getByText("1 pinch salt")).toBeVisible()

  // Linked Recipe opens at its own Yield with a note.
  await page.getByRole("button", { name: /How to make green chutney/ }).click()
  await expect(page.getByRole("heading", { name: chutneyTitle })).toBeVisible()
  await expect(page.getByTestId("linked-recipe-yield-note")).toContainText("Shown at its own yield")
  await expect(page.getByText(/1½\s*\(1\.5\)\s*tbsp\s*lemon juice/)).toBeVisible()
  await page.getByRole("button", { name: new RegExp(`Back to ${mainTitle}`) }).click()

  // Scaled Yield persists across reload.
  await page.reload()
  await expect(page.getByTestId("yield-stepper-value")).toHaveText("6 sandwiches")
  await expect(page.getByText("300 g paneer")).toBeVisible()

  // Enter Cook Mode.
  if (isPhone(page)) {
    await page.getByRole("button", { name: /Ready to cook\?/ }).click()
  } else {
    await page.getByRole("button", { name: "Start cooking" }).click()
  }
  await expect(page.getByTestId("cook-mode")).toBeVisible()

  // Intro card shows Yield stepper and scaling note.
  await expect(page.getByTestId("yield-stepper-value")).toHaveText("6 sandwiches")
  await expect(page.getByTestId("cook-scaled-note")).toContainText(
    "Scaled to 6 sandwiches. Amounts in the basket are scaled; numbers written in the Steps are not.",
  )

  // Basket shows scaled line and scaled amounts.
  await page.getByRole("button", { name: "Ingredients", exact: true }).click()
  await expect(page.getByTestId("basket-scaled-line")).toHaveText(
    "For 6 sandwiches · Recipe makes 4",
  )
  await expect(page.getByText("300 g paneer")).toBeVisible()
  await page.getByRole("button", { name: "Done" }).click()

  // Step 1 has two Timers -> "2 timers" opens sheet to pick.
  await page.keyboard.press("ArrowRight")
  await expect(page.getByTestId("cook-timer-button")).toContainText("2 timers")
  await page.getByTestId("cook-timer-button").click()
  await page.getByRole("button", { name: "Start 2 min" }).click()
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible()
  await page.getByRole("button", { name: "Pause" }).click()
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible()
  await page.getByRole("button", { name: "Resume" }).click()
  await page.getByRole("button", { name: "+1 min" }).click()
  await page.getByRole("button", { name: "Back" }).click()

  // First-Timer hint appears on the first Timer start.
  await expect(page.getByTestId("first-timer-hint")).toContainText("Keep Recipe Dock open")

  // Step 2 has a range Timer ("12-18 min"); starting it gives two concurrent Timers (+1).
  await page.keyboard.press("ArrowRight")
  await expect(page.getByTestId("cook-timer-button")).toContainText("Start 12-18 min")
  await page.getByTestId("cook-timer-button").click()
  await expect(page.getByTestId("cook-timer-button")).toContainText("+1")

  // Step 3 has 10 min disabled by owner -> only "Start 20 min" (not "2 timers").
  await page.keyboard.press("ArrowRight")
  await expect(page.getByTestId("cook-timer-button")).toContainText("Start 20 min")

  // Leave Cook Mode -> running Timer pill shows on the Overview and survives reload.
  await page.getByRole("button", { name: "Leave Cook Mode" }).click()
  await expect(page.getByTestId("overview-timer-pill")).toBeVisible()
  await expect(page.getByTestId("overview-timer-pill")).toContainText("+1")

  await page.reload()
  await expect(page.getByTestId("overview-timer-pill")).toBeVisible()

  // Fast-forward the range Timer (Step 2) to finish now -> "Is it done yet?" card.
  await page.evaluate(() => {
    const raw = localStorage.getItem("rd-cook-timers")
    if (raw === null) return
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return
    for (const entry of parsed) {
      if (
        typeof entry === "object" &&
        entry !== null &&
        "stepNumber" in entry &&
        entry.stepNumber === 2
      ) {
        Object.assign(entry, { endAt: Date.now() - 1000 })
      }
    }
    localStorage.setItem("rd-cook-timers", JSON.stringify(parsed))
  })
  await page.reload()
  await expect(page.getByTestId("timer-done-overlay")).toBeVisible()
  await expect(page.getByRole("heading", { name: "Is it done yet?" })).toBeVisible()
  await expect(page.getByText("Have a look. The Recipe allows up to 18 min.")).toBeVisible()
  await page.getByRole("button", { name: "Yes, it's done" }).click()
  await expect(page.getByTestId("timer-done-overlay")).toBeHidden()

  // Fast-forward Step 1 Timer to 3 min ago (simulating locked screen) -> "finished 3 min ago".
  await page.evaluate(() => {
    const raw = localStorage.getItem("rd-cook-timers")
    if (raw === null) return
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return
    for (const entry of parsed) {
      if (
        typeof entry === "object" &&
        entry !== null &&
        "stepNumber" in entry &&
        entry.stepNumber === 1
      ) {
        Object.assign(entry, { endAt: Date.now() - 3 * 60_000 - 5000 })
      }
    }
    localStorage.setItem("rd-cook-timers", JSON.stringify(parsed))
  })
  await page.reload()
  await expect(page.getByTestId("timer-done-overlay")).toBeVisible()
  await expect(page.getByRole("heading", { name: /Step 1 timer finished 3 min ago/ })).toBeVisible()
  await page.getByRole("button", { name: "Dismiss" }).click()
  await expect(page.getByTestId("timer-done-overlay")).toBeHidden()
})

test("Editor shows detected Timer chips under Steps and lets the owner switch one off", async ({
  page,
}) => {
  await signInAsNewMember(page.request, "Tariq Ali")
  const title = `Roast Chicken ${crypto.randomUUID().slice(0, 8)}`
  const created = await page.request.post("/api/recipes", {
    data: {
      title,
      description: "",
      yield: { count: 4, noun: "servings" },
      totalTime: 60,
      ingredientSections: [],
      ingredients: [
        {
          id: "ing-1",
          sectionId: null,
          quantity: { amount: 1, upTo: null },
          unit: "kg",
          name: "chicken",
          note: "",
          optional: false,
          linkedRecipeId: null,
        },
      ],
      tips: [],
      steps: [
        {
          id: "step-1",
          text: "Roast for 45 min, then rest for 10 min before carving.",
          ingredients: [{ ingredientId: "ing-1", amount: null }],
          tips: [],
        },
      ],
    },
  })
  expect(created.ok()).toBe(true)
  const draft: unknown = await created.json()
  if (typeof draft !== "object" || draft === null || !("id" in draft)) {
    throw new Error(`unexpected draft response: ${JSON.stringify(draft)}`)
  }
  const recipeId = String(draft.id)

  await page.goto(`/recipes/${recipeId}/edit?screen=steps`)
  const chips = page.getByTestId("step-timer-chip")
  await expect(chips).toHaveCount(2)
  await expect(chips.nth(0)).toHaveAttribute("aria-pressed", "true")
  await expect(chips.nth(1)).toHaveAttribute("aria-pressed", "true")

  // Switch off the second detected Timer ("10 min").
  await chips.nth(1).click()
  await expect(chips.nth(1)).toHaveAttribute("aria-pressed", "false")

  // Continue saves the Draft; wait for the save to settle before revisiting Steps.
  const saveDone = page.waitForResponse(
    (res) =>
      res.request().method() === "PUT" &&
      res.url().includes(`/api/recipes/${recipeId}`) &&
      res.ok(),
  )
  await page.getByRole("button", { name: "Continue" }).click()
  await saveDone
  await expect(page).toHaveURL(/screen=photo/)
  await page.goto(`/recipes/${recipeId}/edit?screen=steps`)
  const reloadedChips = page.getByTestId("step-timer-chip")
  await expect(reloadedChips).toHaveCount(2)
  await expect(reloadedChips.nth(0)).toHaveAttribute("aria-pressed", "true")
  await expect(reloadedChips.nth(1)).toHaveAttribute("aria-pressed", "false")
})
