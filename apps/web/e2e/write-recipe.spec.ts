import { expect, test } from "@playwright/test"

import { signInAsNewMember } from "./support.ts"

test("a Member writes a Recipe one question at a time and publishes it", async ({
  page,
  isMobile,
}) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  await page.goto("/recipes")
  if (isMobile) {
    await page.getByRole("button", { name: "Add recipe" }).click()
    await page.getByRole("button", { name: /Write a recipe/ }).click()
  } else {
    await page.getByRole("link", { name: "Write a recipe" }).click()
  }

  // Name: nothing is greyed out, and errors show only after Continue.
  await expect(page.getByText("Step 1 of 6")).toBeVisible()
  const next = page.getByRole("button", { name: "Continue" })
  await expect(next).toBeEnabled()
  await expect(page.getByText("Give your recipe a name")).toBeHidden()
  await next.click()
  await expect(page.getByText("Give your recipe a name")).toBeVisible()
  await page.getByLabel("Recipe name").fill("Chicken karahi")
  await page.getByLabel("Description").fill("Friday nights at Nani's.")
  await next.click()

  // Yield
  await expect(page.getByText("Step 2 of 6")).toBeVisible()
  await page.getByRole("button", { name: "More" }).click()
  await page.getByRole("button", { name: "More" }).click()
  await page.getByRole("button", { name: "More" }).click()
  await expect(page.getByLabel("How many")).toHaveValue("4")
  await page.getByRole("radio", { name: "servings" }).check()
  await next.click()

  // Time
  await expect(page.getByText("Step 3 of 6")).toBeVisible()
  await page.getByRole("radio", { name: "45 min" }).check()
  await next.click()

  // Ingredients: the composer reads "250 g chicken" into amount and unit.
  await expect(page.getByText("Step 4 of 6")).toBeVisible()
  await next.click()
  await expect(page.getByText("Add at least one ingredient")).toBeVisible()
  const composer = page.getByLabel("Add an ingredient")
  await composer.fill("250 g chicken")
  await expect(page.getByLabel("Amount")).toHaveValue("250")
  await expect(page.getByLabel("Unit")).toHaveValue("g")
  await composer.press("Enter")
  await composer.fill("salt to taste")
  await page.getByRole("button", { name: "Add ingredient" }).click()
  await page.getByLabel("Amount").selectOption("3")
  await composer.fill("tomatoes")
  await composer.press("Enter")
  await expect(page.getByRole("button", { name: "250 g chicken" })).toBeVisible()
  await expect(page.getByRole("button", { name: "3 tomatoes" })).toBeVisible()

  // Tapping a row opens its edit sheet.
  await page.getByRole("button", { name: "3 tomatoes" }).click()
  const sheet = page.getByRole("dialog", { name: "Edit ingredient" })
  await sheet.getByLabel("Note").fill("chopped")
  await sheet.getByRole("button", { name: "Done" }).click()
  await expect(page.getByRole("main").getByText("chopped")).toBeVisible()
  await next.click()

  // Steps
  await expect(page.getByText("Step 5 of 6")).toBeVisible()
  const stepComposer = page.getByLabel("Describe the next step")
  await stepComposer.fill("Brown the chicken in hot oil.")
  await page.getByRole("button", { name: "Add step" }).click()
  await stepComposer.fill("Add the tomatoes and cook them down.")
  await page.getByRole("button", { name: "Add step" }).click()
  await expect(page.getByRole("button", { name: /^1\s*Brown the chicken/ })).toBeVisible()
  await expect(page.getByRole("button", { name: /^2\s*Add the tomatoes/ })).toBeVisible()
  await next.click()

  // Photo and tags can wait.
  await expect(page.getByText("Last step")).toBeVisible()
  await page.getByRole("button", { name: "Skip for now" }).click()

  // Review: the first publish is preselected Private.
  await expect(page.getByRole("heading", { name: "Look it over" })).toBeVisible()
  await expect(page.getByRole("radio", { name: /Private/ })).toBeChecked()
  await page.getByRole("radio", { name: /Public/ }).check()
  await page.getByRole("button", { name: "Publish publicly" }).click()

  // The Recipe Overview
  await expect(page.getByRole("heading", { level: 1, name: "Chicken karahi" })).toBeVisible()
  await expect(page.getByText("Friday nights at Nani's.")).toBeVisible()
  await expect(page.getByTestId("yield-stepper-value")).toHaveText("4 servings")
  await expect(page.getByText("45 min", { exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: "Aisha Khan" })).toBeVisible()
  const ingredients = page.getByRole("list", { name: "Ingredients" })
  await expect(ingredients.getByRole("listitem")).toHaveText([
    "250 g chicken",
    "salt to taste",
    /3 tomatoes\s*chopped/,
  ])
  if (isMobile) {
    await page.getByRole("tab", { name: /^Method/ }).click()
  }
  await expect(page.getByRole("list", { name: "Steps" }).getByRole("listitem")).toHaveText([
    /Brown the chicken in hot oil\./,
    /Add the tomatoes and cook them down\./,
  ])

  await page.goto("/recipes")
  await expect(page.getByRole("link", { name: /Chicken karahi/ })).toBeVisible()
})

test("a half-written Recipe stays a Draft only its owner can see", async ({ page, browser }) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  await page.goto("/recipes/new")
  await page.getByLabel("Recipe name").fill("Nani's biryani")
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Step 2 of 6")).toBeVisible()
  // "Close" on a phone, "My Recipes" at the top left on desktop.
  await page.getByRole("button", { name: /^(Close|My Recipes)$/ }).click()

  await expect(page).toHaveURL(/\/recipes$/)
  const draft = page.getByRole("link", { name: /Nani's biryani/ })
  await expect(draft).toContainText("Draft")
  const recipeId = /\/recipes\/([^/]+)\/edit/.exec((await draft.getAttribute("href")) ?? "")?.[1]
  expect(recipeId).toBeDefined()

  const other = await browser.newPage()
  await signInAsNewMember(other.request, "Bilal")
  await other.goto(`/recipes/${recipeId}`)
  await expect(other.getByText("This Recipe isn't available")).toBeVisible()
  await expect(other.getByText("Nani's biryani")).toBeHidden()
  await other.close()
})

test("failing Publish Checks show where they are, with a Fix link", async ({ page }) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  const res = await page.request.post("/api/recipes", {
    data: {
      title: "Karahi",
      description: "",
      yield: { count: 2, noun: "servings" },
      totalTime: 30,
      ingredientSections: [],
      ingredients: [],
      steps: [],
    },
  })
  const body: unknown = await res.json()
  if (typeof body !== "object" || body === null || !("id" in body)) {
    throw new Error(`unexpected create response: ${JSON.stringify(body)}`)
  }
  const id = String(body.id)
  await page.goto(`/recipes/${id}/edit?screen=review`)

  await expect(page.getByText("Add at least one ingredient")).toBeHidden()
  await page.getByRole("button", { name: "Publish privately" }).click()

  await expect(page.getByText("Add at least one ingredient")).toBeVisible()
  await expect(page.getByText("Add at least one step")).toBeVisible()
  await page.getByRole("button", { name: "Fix: Add at least one step" }).click()
  await expect(page.getByText("Step 5 of 6")).toBeVisible()
})

test("unsaved editor changes survive reload on the device and clear after saving", async ({
  page,
}) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  const res = await page.request.post("/api/recipes", {
    data: {
      title: "Original Title",
      description: "",
      yield: { count: 2, noun: "servings" },
      totalTime: 30,
      ingredientSections: [],
      ingredients: [],
      steps: [],
    },
  })
  const body: unknown = await res.json()
  if (typeof body !== "object" || body === null || !("id" in body)) {
    throw new Error(`unexpected create response: ${JSON.stringify(body)}`)
  }
  const id = String(body.id)

  await page.goto(`/recipes/${id}/edit?screen=name`)
  const titleInput = page.getByLabel(/Recipe name/i)
  await expect(titleInput).toHaveValue("Original Title")
  await titleInput.fill("Unsaved Local Edit")

  // Reload without clicking Continue/Save: local unsaved change is restored.
  await page.reload()
  await expect(page.getByLabel(/Recipe name/i)).toHaveValue("Unsaved Local Edit")

  // Clicking Continue persists to the server and clears the local draft key.
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Step 2 of 6")).toBeVisible()
  const stored = await page.evaluate(
    (key) => window.localStorage.getItem(key),
    `rd-editor-draft:${id}`,
  )
  expect(stored).toBeNull()
})
