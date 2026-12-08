import { type APIRequestContext, expect, test } from "@playwright/test"

import { signInAsNewMember } from "./support.ts"

interface Created {
  readonly id: string
  readonly version: number
}

const ingredient = (name: string, linkedRecipeId: string | null = null) => ({
  id: crypto.randomUUID(),
  sectionId: null,
  quantity: null,
  unit: null,
  name,
  note: "",
  optional: false,
  linkedRecipeId,
})

const recipe = (title: string, ingredients: ReadonlyArray<ReturnType<typeof ingredient>>) => ({
  title,
  description: "",
  yield: { count: 4, noun: "servings" },
  totalTime: 30,
  ingredientSections: [],
  ingredients,
  steps: [{ id: crypto.randomUUID(), text: `Make the ${title.toLowerCase()}.`, ingredients: [] }],
})

const created = async (res: Awaited<ReturnType<APIRequestContext["post"]>>): Promise<Created> => {
  expect(res.ok()).toBe(true)
  const body: unknown = await res.json()
  if (typeof body !== "object" || body === null || !("id" in body) || !("version" in body)) {
    throw new Error(`unexpected response: ${JSON.stringify(body)}`)
  }
  return { id: String(body.id), version: Number(body.version) }
}

const createDraft = async (request: APIRequestContext, content: ReturnType<typeof recipe>) =>
  created(await request.post("/api/recipes", { data: content }))

const publish = async (
  request: APIRequestContext,
  draft: Created,
  visibility: "private" | "public",
) =>
  created(
    await request.post(`/api/recipes/${draft.id}/publish`, {
      data: { baseVersion: draft.version, visibility },
    }),
  )

test("a Member links an Ingredient to a Recipe, shares it too, and cooks open it", async ({
  page,
}) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  // Other runs' Public Recipes share the database, so this one has its own name.
  const title = `Garam masala ${crypto.randomUUID().slice(0, 6)}`
  const masala = await publish(
    page.request,
    await createDraft(page.request, recipe(title, [ingredient("cumin seeds")])),
    "private",
  )
  const karahi = await createDraft(
    page.request,
    recipe("Chicken karahi", [ingredient("chicken"), ingredient("garam masala")]),
  )

  // "Link a recipe" in the Ingredient sheet
  await page.goto(`/recipes/${karahi.id}/edit?screen=ingredients`)
  await page.getByRole("button", { name: "garam masala" }).click()
  const sheet = page.getByRole("dialog", { name: "Edit ingredient" })
  await sheet.getByRole("button", { name: "Link a recipe" }).click()
  const picker = page.getByRole("dialog", { name: "Link a recipe" })
  await picker.getByLabel("Find a recipe").fill(title.toLowerCase())
  await picker.getByRole("button", { name: title }).click()
  await expect(sheet.getByText(`How to make: ${title}`)).toBeVisible()
  await sheet.getByRole("button", { name: "Done" }).click()
  await expect(
    page.getByRole("button", { name: `garam masala How to make: ${title}` }),
  ).toBeVisible()

  // Publishing publicly asks to share the private Garam masala too.
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Step 5 of 6")).toBeVisible()
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Last step")).toBeVisible()
  await page.getByRole("button", { name: "Skip for now" }).click()
  await page.getByRole("radio", { name: /Public/ }).check()
  await page.getByRole("button", { name: "Publish publicly" }).click()
  const prompt = page.getByRole("dialog", { name: "Share it too?" })
  await expect(prompt.getByText(title)).toBeVisible()
  await prompt.getByRole("button", { name: "Share it too" }).click()

  // The Recipe Overview: "How to make" opens it in a sheet with a way back.
  await expect(page.getByRole("heading", { level: 1, name: "Chicken karahi" })).toBeVisible()
  await page.getByRole("button", { name: "How to make garam masala" }).click()
  const linked = page.getByRole("dialog", { name: title })
  await expect(linked.getByText("cumin seeds")).toBeVisible()
  await linked.getByRole("button", { name: "Back to Chicken karahi" }).click()
  await expect(linked).toBeHidden()
  await expect(page.getByRole("heading", { level: 1, name: "Chicken karahi" })).toBeVisible()

  const shared = await (await page.request.get(`/api/recipes/${masala.id}`)).json()
  expect(shared).toMatchObject({ recipe: { visibility: "public" } })
})

test("a link to the owner's Recipe that isn't shared says so; other links read as plain", async ({
  page,
  browser,
}) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  const masala = await publish(
    page.request,
    await createDraft(page.request, recipe("Garam masala", [ingredient("cumin seeds")])),
    "private",
  )
  const dough = await createDraft(page.request, recipe("Dough", [ingredient("flour")]))
  const karahi = await publish(
    page.request,
    await createDraft(
      page.request,
      recipe("Chicken karahi", [
        ingredient("garam masala", masala.id),
        ingredient("dough", dough.id),
      ]),
    ),
    "public",
  )

  const other = await browser.newPage()
  await signInAsNewMember(other.request, "Bilal")
  await other.goto(`/recipes/${karahi.id}`)
  await expect(other.getByRole("heading", { level: 1, name: "Chicken karahi" })).toBeVisible()
  await expect(other.getByRole("button", { name: "How to make dough" })).toBeHidden()
  await other.getByRole("button", { name: "How to make garam masala" }).click()
  const sheet = other.getByRole("dialog")
  await expect(sheet.getByText("This one hasn't been shared with you")).toBeVisible()
  await sheet.getByRole("button", { name: "Back to Chicken karahi" }).click()
  await expect(sheet).toBeHidden()
  await other.close()
})
