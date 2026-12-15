import { type APIRequestContext, expect, test } from "@playwright/test"

import { signInAsNewMember } from "./support.ts"

const publishable = (overrides: {
  readonly title: string
  readonly totalTime: 15 | 30 | 45 | 60 | 120 | 180
  readonly ingredient?: string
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

test("Desktop search dropdown, two-column results, Group scope and Total Time chips", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Desktop search layout test")

  const suffix = crypto.randomUUID().slice(0, 6)
  await signInAsNewMember(page.request, `Aisha ${suffix}`)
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
      tags: [`eid-${suffix}`],
    }),
    "public",
  )
  await createAndPublish(
    page.request,
    publishable({ title: slowTitle, totalTime: 180, ingredient: `saffron-${suffix}` }),
    "public",
  )
  await createAndPublish(
    page.request,
    publishable({ title: groupOnlyTitle, totalTime: 120 }),
    "group",
    [groupId],
  )
  await page.request.put(`/api/recipes/${fastId}/favorite`)

  await page.goto("/recipes")

  // Total Time chip narrows My Recipes, and tapping it again clears it.
  await expect(page.getByRole("link", { name: new RegExp(fastTitle) })).toBeVisible()
  await expect(page.getByRole("link", { name: new RegExp(slowTitle) })).toBeVisible()
  await page.getByRole("button", { name: "15 min" }).click()
  await expect(page.getByRole("link", { name: new RegExp(fastTitle) })).toBeVisible()
  await expect(page.getByRole("link", { name: new RegExp(slowTitle) })).toBeHidden()
  await page.getByRole("button", { name: "15 min" }).click()
  await expect(page.getByRole("link", { name: new RegExp(slowTitle) })).toBeVisible()

  // Desktop ~520 px search box with matching-width dropdown and live suggestions.
  const searchBox = page.getByRole("searchbox", { name: "Search recipes" })
  await searchBox.click()
  await expect(page.getByRole("region", { name: "Search suggestions" })).toBeVisible()
  const inputBox = await searchBox.boundingBox()
  const dropdownBox = await page.getByRole("region", { name: "Search suggestions" }).boundingBox()
  expect(inputBox?.width).toBeGreaterThanOrEqual(500)
  expect(Math.abs((inputBox?.width ?? 0) - (dropdownBox?.width ?? 0))).toBeLessThanOrEqual(2)

  await searchBox.fill(`saffron ${suffix}`)
  await expect(
    page.getByRole("button", { name: new RegExp(`Search “saffron ${suffix}”`) }),
  ).toBeVisible()
  await searchBox.press("Enter")

  // Results header, Clear search, and two-column grid.
  await expect(
    page.getByRole("heading", { name: new RegExp(`Results for “saffron ${suffix}”`) }),
  ).toBeVisible()
  const gridColumns = await page
    .getByRole("list", { name: "Search results" })
    .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length)
  expect(gridColumns).toBe(2)

  // Total Time chip also filters search results.
  await page.getByRole("button", { name: "2 h+" }).click()
  await expect(page.getByRole("link", { name: slowTitle })).toBeVisible()
  await expect(page.getByRole("link", { name: fastTitle })).toBeHidden()
  await page.getByRole("button", { name: "2 h+" }).click()

  // Clear search returns to the list.
  await page.getByRole("button", { name: "Clear search", exact: true }).click()
  await expect(
    page.getByRole("heading", { name: new RegExp(`Results for “saffron ${suffix}”`) }),
  ).toBeHidden()

  // Recent search appears in dropdown and can be removed.
  await searchBox.click()
  await expect(page.getByRole("region", { name: "Recent searches" })).toBeVisible()
  await page.getByRole("button", { name: `Remove saffron ${suffix} from recent searches` }).click()
  await expect(page.getByRole("region", { name: "Recent searches" })).toBeHidden()

  // Group Page search is scoped to that Group ("Search this Group").
  await page.goto(`/groups/${groupId}`)
  const groupSearch = page.getByRole("searchbox", { name: "Search this Group" })
  await groupSearch.fill(`saffron ${suffix}`)
  await groupSearch.press("Enter")
  await expect(page.getByRole("link", { name: groupOnlyTitle })).toBeVisible()
  await expect(page.getByRole("link", { name: fastTitle })).toBeHidden()

  // Favorites and Explore also have Total Time chips.
  await page.goto("/favorites")
  await expect(page.getByRole("button", { name: "15 min" })).toBeVisible()
  await page.goto("/explore")
  await expect(page.getByRole("button", { name: "15 min" })).toBeVisible()
})

test("Phone 390px single-row Total Time chips, full search screen and editable query pill", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "Mobile search layout test")
  await page.setViewportSize({ width: 390, height: 844 })

  const suffix = crypto.randomUUID().slice(0, 6)
  await signInAsNewMember(page.request, `Bilal ${suffix}`)
  const title = `Karahi ${suffix}`
  await createAndPublish(
    page.request,
    publishable({ title, totalTime: 30, tags: ["dinner"] }),
    "private",
  )

  await page.goto("/recipes")
  await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible()

  // All five Total Time chips fit on one row at 390 px without wrapping or overflow.
  const chipLabels = ["15 min", "30 min", "1 h", "1-2 h", "2 h+"]
  const boxes = await Promise.all(
    chipLabels.map((label) => page.getByRole("button", { name: label }).boundingBox()),
  )
  const firstY = boxes[0]?.y ?? 0
  for (const box of boxes) {
    expect(box).not.toBeNull()
    expect(Math.abs((box?.y ?? 0) - firstY)).toBeLessThanOrEqual(2)
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390)
  }

  // Search icon opens full-screen search dialog with Cancel and suggested Tags.
  await page.getByRole("button", { name: "Search recipes" }).click()
  const dialog = page.getByRole("dialog", { name: "Search recipes" })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeVisible()
  await expect(dialog.getByRole("region", { name: "Suggested tags" })).toBeVisible()

  // Typing shows "Search “…”" with count; submitting returns with an editable pill.
  const input = dialog.getByRole("searchbox", { name: "Search recipes" })
  await input.fill(`kar ${suffix}`)
  await expect(
    dialog.getByRole("button", { name: new RegExp(`Search “kar ${suffix}”`) }),
  ).toBeVisible()
  await input.press("Enter")

  await expect(dialog).toBeHidden()
  const editPill = page.getByRole("button", { name: `Edit search "kar ${suffix}"` })
  await expect(editPill).toBeVisible()
  await expect(page.getByRole("link", { name: title })).toBeVisible()

  // Tapping the pill reopens the search screen with the query prefilled.
  await editPill.click()
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole("searchbox", { name: "Search recipes" })).toHaveValue(
    `kar ${suffix}`,
  )
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(dialog).toBeHidden()
})
