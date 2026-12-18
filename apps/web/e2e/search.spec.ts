import { type APIRequestContext, expect, test } from "@playwright/test"

import { signInAsNewMember } from "./support.ts"

const publishable = (overrides: {
  readonly title: string
  readonly totalTime: 15 | 30 | 45 | 60 | 120 | 180
  readonly ingredient?: string
  readonly cuisines?: ReadonlyArray<string>
  readonly mealTypes?: ReadonlyArray<string>
  readonly foodCategories?: ReadonlyArray<string>
  readonly tags?: ReadonlyArray<string>
}) => ({
  title: overrides.title,
  description: "Family recipe.",
  yield: { count: 4, noun: "servings" },
  totalTime: overrides.totalTime,
  ingredientSections: [],
  ingredients: [
    {
      id: "ing-1",
      sectionId: null,
      quantity: null,
      unit: null,
      name: overrides.ingredient ?? "coriander",
      note: "",
      optional: false,
      linkedRecipeId: null,
    },
  ],
  steps: [{ id: "step-1", text: "Cook until tender.", ingredients: [] }],
  cuisines: overrides.cuisines ?? [],
  mealTypes: overrides.mealTypes ?? [],
  foodCategories: overrides.foodCategories ?? [],
  tags: overrides.tags ?? [],
})

const createAndPublish = async (
  request: APIRequestContext,
  body: ReturnType<typeof publishable>,
  visibility: "private" | "group" | "public" = "private",
  groupIds: ReadonlyArray<string> = [],
) => {
  const created = await (await request.post("/api/recipes", { data: body })).json()
  const id = String(created.id)
  const pub = await request.post(`/api/recipes/${id}/publish`, {
    data: { baseVersion: 1, visibility, groupIds },
  })
  expect(pub.ok()).toBe(true)
  return id
}

const createGroup = async (request: APIRequestContext, name: string) => {
  const res = await request.post("/api/groups", { data: { name, description: "" } })
  expect(res.ok()).toBe(true)
  const body = await res.json()
  return String(body.id)
}

test("Consistent structured filters across Explore, Favorites, Group Page, and Member Profile", async ({
  page,
}) => {
  const suffix = crypto.randomUUID().slice(0, 6)
  const member = await signInAsNewMember(page.request, `Aisha ${suffix}`)
  const groupId = await createGroup(page.request, `Family ${suffix}`)

  const fastTitle = `Saffron Eggs ${suffix}`
  const slowTitle = `Saffron Biryani ${suffix}`
  const groupOnlyTitle = `Saffron Haleem ${suffix}`

  const fastId = await createAndPublish(
    page.request,
    publishable({
      title: fastTitle,
      totalTime: 15,
      ingredient: `saffron-${suffix}`,
      cuisines: ["Italian"],
      mealTypes: ["Breakfast"],
      tags: [`eid-${suffix}`],
    }),
    "public",
  )
  await createAndPublish(
    page.request,
    publishable({
      title: slowTitle,
      totalTime: 180,
      ingredient: `saffron-${suffix}`,
      cuisines: ["Pakistani"],
      mealTypes: ["Dinner"],
    }),
    "public",
  )
  await createAndPublish(
    page.request,
    publishable({
      title: groupOnlyTitle,
      totalTime: 120,
      cuisines: ["Pakistani"],
      mealTypes: ["Dinner"],
    }),
    "group",
    [groupId],
  )
  await page.request.put(`/api/recipes/${fastId}/favorite`)

  // 1. Explore (Public Feed) has SearchFilterBar, QuickFilterBar, and Calm Drawer.
  await page.goto("/explore")
  await expect(page.getByRole("link", { name: new RegExp(fastTitle) })).toBeVisible()
  await expect(page.getByRole("link", { name: new RegExp(slowTitle) })).toBeVisible()

  await page.getByRole("searchbox", { name: "Search recipes" }).fill(`saffron-${suffix}`)
  await expect(page.getByRole("link", { name: new RegExp(fastTitle) })).toBeVisible()
  await expect(page.getByRole("link", { name: new RegExp(slowTitle) })).toBeVisible()

  // Quick Filter chip narrows Public Feed and toggles back off.
  await page.getByRole("button", { name: "≤ 15 min", exact: true }).click()
  await expect(page.getByRole("link", { name: new RegExp(fastTitle) })).toBeVisible()
  await expect(page.getByRole("link", { name: new RegExp(slowTitle) })).toBeHidden()
  await page.getByRole("button", { name: "≤ 15 min", exact: true }).click()
  await expect(page.getByRole("link", { name: new RegExp(slowTitle) })).toBeVisible()

  // Calm Drawer opens on Explore and filters by Cuisine.
  await page.getByRole("button", { name: /^Filters/ }).click()
  const dialog = page.getByRole("dialog", { name: "Filters" })
  await expect(dialog).toBeVisible()
  await dialog.getByRole("button", { name: "Pakistani" }).click()
  await dialog.getByRole("button", { name: /^Show \d+ recipe/ }).click()
  await expect(page.getByRole("link", { name: new RegExp(slowTitle) })).toBeVisible()
  await expect(page.getByRole("link", { name: new RegExp(fastTitle) })).toBeHidden()

  // 2. Favorites has the same structured filters.
  await page.goto("/favorites")
  await expect(page.getByRole("link", { name: new RegExp(fastTitle) })).toBeVisible()
  await expect(page.getByRole("button", { name: /^Filters/ })).toBeVisible()
  await page.getByRole("button", { name: "Dinner", exact: true }).click()
  await expect(page.getByText("No recipes match these filters.")).toBeVisible()
  await page.getByRole("button", { name: "Clear all filters" }).click()
  await expect(page.getByRole("link", { name: new RegExp(fastTitle) })).toBeVisible()

  // 3. Group Page has the same structured filters scoped to the Group.
  await page.goto(`/groups/${groupId}`)
  await expect(page.getByRole("link", { name: groupOnlyTitle })).toBeVisible()
  await expect(page.getByRole("button", { name: /^Filters/ })).toBeVisible()
  await page.getByRole("searchbox", { name: "Search this Group" }).fill(`Haleem ${suffix}`)
  await expect(page.getByRole("link", { name: groupOnlyTitle })).toBeVisible()
  await expect(page.getByRole("link", { name: new RegExp(fastTitle) })).toBeHidden()

  // 4. Member Profile has the same structured filters.
  await page.goto(`/members/${member}`)
  await expect(page.getByRole("link", { name: new RegExp(fastTitle) })).toBeVisible()
  await expect(page.getByRole("link", { name: new RegExp(slowTitle) })).toBeVisible()
  await expect(page.getByRole("button", { name: /^Filters/ })).toBeVisible()
  await page.getByRole("button", { name: "≤ 15 min", exact: true }).click()
  await expect(page.getByRole("link", { name: new RegExp(fastTitle) })).toBeVisible()
  await expect(page.getByRole("link", { name: new RegExp(slowTitle) })).toBeHidden()
})
