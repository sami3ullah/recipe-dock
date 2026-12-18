import { expect, type Page, test } from "@playwright/test"

import { isPhone, signInAsNewMember } from "./support.ts"

/** A real JPEG, drawn by the browser itself, so it can be decoded, resized and uploaded. */
const photo = async (page: Page) => {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement("canvas")
    canvas.width = 2400
    canvas.height = 1800
    const context = canvas.getContext("2d")
    if (context !== null) {
      context.fillStyle = "#c2491d"
      context.fillRect(0, 0, 2400, 1800)
    }
    return canvas.toDataURL("image/jpeg", 0.9)
  })
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64")
}

/** A Draft with a name, servings, time and two Ingredients, opened on the Steps screen. */
const draftAtSteps = async (page: Page) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  const res = await page.request.post("/api/recipes", {
    data: {
      title: "Chicken karahi",
      description: "",
      yield: { count: 4, noun: "servings" },
      totalTime: 45,
      ingredientSections: [],
      ingredients: [
        {
          id: "chicken",
          sectionId: null,
          quantity: { amount: 500, upTo: null },
          unit: "g",
          name: "Chicken breast",
          note: "",
          optional: false,
          linkedRecipeId: null,
        },
        {
          id: "tomato",
          sectionId: null,
          quantity: { amount: 3, upTo: null },
          unit: null,
          name: "tomatoes",
          note: "",
          optional: false,
          linkedRecipeId: null,
        },
      ],
      steps: [],
    },
  })
  const body: unknown = await res.json()
  if (typeof body !== "object" || body === null || !("id" in body)) {
    throw new Error(`unexpected create response: ${JSON.stringify(body)}`)
  }
  const id = String(body.id)
  await page.goto(`/recipes/${id}/edit?screen=steps`)
  await expect(page.getByRole("heading", { name: "How do you make it?" })).toBeVisible()
  return id
}

test("Steps link their Ingredients, split, reorder and carry Tips to the Overview", async ({
  page,
  isMobile,
}) => {
  await draftAtSteps(page)
  const composer = page.getByLabel("Describe the next step")

  // Ingredients are pre-filled from the Step's words.
  await composer.fill("Brown the chicken in hot oil. Add 2 tbsp of the tomatoes and stir well.")
  await page.getByRole("button", { name: "Add step" }).click()
  await composer.fill("Serve hot.")
  await page.getByRole("button", { name: "Add step" }).click()
  const steps = page.getByRole("main").getByRole("list", { name: "Steps" })
  await expect(steps.getByText("Uses Chicken breast, tomatoes")).toBeVisible()

  // The Step sheet: counter, amount hint, Split in two.
  await steps.getByRole("button", { name: /^1\s*Brown the chicken/ }).click()
  const sheet = page.getByRole("dialog", { name: "Step 1" })
  await expect(sheet.getByText("71/250")).toBeVisible()
  await expect(sheet.getByText(/link the ingredient below/)).toBeVisible()
  await expect(sheet.getByRole("button", { name: "Chicken breast" })).toHaveAttribute(
    "aria-pressed",
    "true",
  )
  await sheet.getByLabel("tomatoes used here").fill("2")
  await sheet.getByRole("button", { name: "Add a warning" }).click()
  await sheet.getByRole("textbox", { name: "Warning" }).fill("The oil spits, stand back.")
  await sheet.getByRole("button", { name: "Split in two" }).click()
  await expect(sheet.getByLabel("What to do")).toHaveValue("Brown the chicken in hot oil.")
  await sheet.getByRole("button", { name: "Done" }).click()
  await expect(sheet).toBeHidden()
  await expect(steps.getByRole("listitem")).toHaveCount(3)
  await expect(steps.getByRole("listitem").nth(1)).toContainText("Add 2 tbsp of the tomatoes")

  // Drag "Serve hot." by its grip (keyboard) to the top.
  const grip = page.getByRole("button", { name: "Move step 3" })
  const live = page.getByRole("status")
  await grip.focus()
  await page.keyboard.press("Space")
  await expect(live).toContainText(/moved over/)
  // KeyboardSensor attaches its keydown listener on a setTimeout(0) after pickup.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)))
  const atStart = (await live.textContent()) ?? ""
  await page.keyboard.press("ArrowUp")
  await expect(live).not.toHaveText(atStart)
  const atMiddle = (await live.textContent()) ?? ""
  await page.keyboard.press("ArrowUp")
  await expect(live).not.toHaveText(atMiddle)
  await page.keyboard.press("Space")
  await expect(steps.getByRole("listitem").first()).toContainText("Serve hot.")

  // A Recipe-wide Tip, and an empty one that is dropped on save.
  await page.getByRole("button", { name: "Add a tip" }).click()
  await page.getByRole("textbox", { name: "Tip" }).first().fill("Use a heavy karahi.")
  await page.getByRole("button", { name: "Add a tip" }).click()
  await page.getByRole("button", { name: "Continue" }).click()

  // Photo and tags, skipped while empty.
  await expect(page.getByText("Last step")).toBeVisible()
  await page.getByRole("button", { name: "Skip for now" }).click()
  await page.getByRole("button", { name: "Publish privately" }).click()

  // The Overview: Recipe Tips visible; Step Tips under their Step (behind Method tab on mobile).
  await expect(page.getByRole("heading", { level: 1, name: "Chicken karahi" })).toBeVisible()
  await expect(page.getByTestId("cover-placeholder")).toBeVisible()
  await expect(page.getByRole("list", { name: "Recipe tips" }).getByRole("listitem")).toHaveText([
    "Use a heavy karahi.",
  ])
  if (isMobile) {
    await expect(page.getByRole("heading", { level: 2, name: "Ingredients" })).toBeVisible()
    await page.getByRole("tab", { name: /^Method/ }).click()
    await expect(page.getByRole("heading", { level: 2, name: "Steps" })).toBeVisible()
  } else {
    const headings = page.getByRole("heading", { level: 2 })
    await expect(headings).toHaveText(["Tips", "Steps", "Comments", "Ingredients"])
  }
  await expect(page.getByRole("list", { name: "Tips for step 2" })).toHaveText(
    /The oil spits, stand back\./,
  )
})

test("a Cover Photo and Tags are added on the Photo and tags screen", async ({ page }) => {
  const id = await draftAtSteps(page)
  await page.goto(`/recipes/${id}/edit?screen=photo`)
  await expect(page.getByRole("button", { name: "Skip for now" })).toBeVisible()

  await page.getByLabel("Add a cover photo").setInputFiles({
    name: "karahi.jpg",
    mimeType: "image/jpeg",
    buffer: await photo(page),
  })
  await expect(page.getByRole("img", { name: "Cover photo" }).first()).toBeVisible()
  await expect(page.getByRole("button", { name: "Continue" })).toBeVisible()

  await page.getByRole("button", { name: "Dinner", exact: true }).click()
  await page.getByRole("button", { name: "Pakistani", exact: true }).click()
  await page.getByRole("button", { name: "Main Course", exact: true }).click()

  await page.getByRole("button", { name: "spicy" }).click()
  await page.getByRole("button", { name: "New tag" }).click()
  await page.getByLabel("New tag").fill("  Eid Special ")
  await page.getByLabel("New tag").press("Enter")
  await expect(page.getByRole("button", { name: "eid special" })).toHaveAttribute(
    "aria-pressed",
    "true",
  )
  await page.getByRole("button", { name: "Continue" }).click()

  await expect(page.getByRole("heading", { name: "Look it over" })).toBeVisible()
  const res = await page.request.get(`/api/recipes/${id}`)
  const body: unknown = await res.json()
  if (
    typeof body !== "object" ||
    body === null ||
    !("recipe" in body) ||
    typeof body.recipe !== "object" ||
    body.recipe === null ||
    !("tags" in body.recipe) ||
    !("mealTypes" in body.recipe) ||
    !("cuisines" in body.recipe) ||
    !("foodCategories" in body.recipe) ||
    !("coverPhotoId" in body.recipe) ||
    typeof body.recipe.coverPhotoId !== "string"
  ) {
    throw new Error(`unexpected recipe response: ${JSON.stringify(body)}`)
  }
  expect(body.recipe.mealTypes).toEqual(["Dinner"])
  expect(body.recipe.cuisines).toEqual(["Pakistani"])
  expect(body.recipe.foodCategories).toEqual(["Main Course"])
  expect(body.recipe.tags).toEqual(["spicy", "eid special"])
  const cover = await page.request.get(`/api/recipes/${id}/cover/${body.recipe.coverPhotoId}/small`)
  expect(cover.ok()).toBe(true)
  expect(cover.headers()["content-type"]).toBe("image/jpeg")

  // Owner-written Tags are suggested to their author.
  await page.goto("/recipes/new?screen=photo")
  const mine = await page.request.get("/api/me/tags")
  expect(await mine.json()).toMatchObject({ yours: ["eid special"] })
})

test("on desktop the rail jumps between screens but stops at the first problem", async ({
  page,
}) => {
  test.skip(isPhone(page), "the rail and live preview are desktop only")
  await signInAsNewMember(page.request, "Aisha Khan")
  await page.goto("/recipes/new")
  const rail = page.getByRole("navigation", { name: "Recipe screens" })
  // Yield (stage 2) and Time (stage 3) stay unticked until visited, even with default values.
  await expect(rail.getByRole("button", { name: /Yield/ })).not.toContainText("done")
  await expect(rail.getByRole("button", { name: /Time/ })).not.toContainText("done")
  await expect(page.getByRole("contentinfo")).toContainText("No ads. No tracking cookies.")

  await page.getByLabel("Recipe name").fill("Nani's biryani")
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Step 2 of 6")).toBeVisible()
  await expect(rail.getByRole("button", { name: /Yield/ })).toContainText("done")
  await expect(rail.getByRole("button", { name: /Time/ })).not.toContainText("done")

  const preview = page.getByRole("complementary", { name: "Preview" })
  await expect(preview).toContainText("Nani's biryani")

  // No Ingredients yet: jumping to review stops on Ingredients with its problem.
  await rail.getByRole("button", { name: /Look it over/ }).click()
  await expect(page.getByText("Step 4 of 6")).toBeVisible()
  await expect(page.getByText("Add at least one ingredient")).toBeVisible()
  await expect(rail.getByRole("button", { name: /Name/ })).toContainText("done")

  // The live preview follows what is typed.
  await page.getByLabel("Add an ingredient").fill("2 cups basmati rice")
  await page.getByLabel("Add an ingredient").press("Enter")
  await expect(preview.getByRole("list", { name: "Ingredients" })).toHaveText(/2 cups basmati rice/)

  // One column edge: the form's content and its Continue button line up.
  const content = await page.getByRole("heading", { name: "What goes in?" }).boundingBox()
  const button = await page.getByRole("button", { name: "Continue" }).boundingBox()
  const composer = await page.getByLabel("Add an ingredient").boundingBox()
  expect(content?.x).toBeDefined()
  expect(Math.abs((button?.x ?? 0) - (content?.x ?? 0))).toBeLessThanOrEqual(1)
  expect(composer?.x ?? 0).toBeGreaterThanOrEqual((content?.x ?? 0) - 1)
})
