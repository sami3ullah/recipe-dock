import { type APIRequestContext, expect, type Page, test } from "@playwright/test"

import { isPhone, signInAsNewMember } from "./support.ts"

const publishable = {
  title: "Chicken karahi",
  description: "",
  yield: { count: 4, noun: "servings" },
  totalTime: 45,
  ingredientSections: [],
  ingredients: [
    {
      id: "ing-1",
      sectionId: null,
      quantity: null,
      unit: null,
      name: "chicken",
      note: "",
      optional: false,
      linkedRecipeId: null,
    },
  ],
  steps: [{ id: "step-1", text: "Brown the chicken.", ingredients: [] }],
}

const idOf = async (res: Awaited<ReturnType<APIRequestContext["post"]>>) => {
  const body: unknown = await res.json()
  if (typeof body !== "object" || body === null || !("id" in body) || !("version" in body)) {
    throw new Error(`unexpected response: ${JSON.stringify(body)}`)
  }
  return { id: String(body.id), version: Number(body.version) }
}

const writeRecipe = async (
  request: APIRequestContext,
  visibility: "private" | "public" | null,
  title = publishable.title,
) => {
  const draft = await idOf(await request.post("/api/recipes", { data: { ...publishable, title } }))
  if (visibility === null) return draft.id
  const res = await request.post(`/api/recipes/${draft.id}/publish`, {
    data: { baseVersion: draft.version, visibility },
  })
  expect(res.ok()).toBe(true)
  return draft.id
}

const openMenu = async (page: Page) => {
  await page.getByRole("button", { name: "Recipe menu" }).click()
  return page.getByRole("dialog", { name: "Recipe menu" })
}

/** Recently deleted: at the foot of My Recipes on phone, its own page on desktop. */
const openRecentlyDeleted = async (page: Page) => {
  if (isPhone(page)) {
    await page.goto("/recipes")
    await page.getByText(/^Recently deleted \(\d+\)$/).click()
  } else {
    await page.goto("/recipes")
    await page.getByRole("link", { name: "Recently deleted" }).click()
    await expect(page.getByRole("heading", { level: 1, name: "Recently deleted" })).toBeVisible()
  }
  return page.getByRole("list", { name: "Recently deleted" })
}

test("an owner unpublishes a Recipe and publishes it again", async ({ page, browser }) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  const id = await writeRecipe(page.request, "public")
  await page.goto(`/recipes/${id}`)

  const menu = await openMenu(page)
  await expect(menu.getByText("Chicken karahi")).toBeVisible()
  await menu.getByRole("button", { name: "Unpublish" }).click()

  const confirm = page.getByRole("dialog", { name: "Unpublish this recipe?" })
  await expect(confirm.getByText(/Hidden from everyone/)).toBeVisible()
  await expect(confirm.getByRole("button", { name: "Make it Private instead" })).toBeVisible()
  await confirm.getByRole("button", { name: "Unpublish" }).click()
  await expect(page.getByText("Draft", { exact: true })).toBeVisible()

  const other = await browser.newPage()
  await signInAsNewMember(other.request, "Bilal")
  await other.goto(`/recipes/${id}`)
  await expect(other.getByText("This Recipe isn't available")).toBeVisible()

  // Republishing preselects the old Visibility.
  await page.getByRole("link", { name: "Carry on writing" }).click()
  await expect(page.getByRole("radio", { name: /Public/ })).toBeChecked()
  await page.getByRole("button", { name: "Publish publicly" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Chicken karahi" })).toBeVisible()

  await other.reload()
  await expect(other.getByRole("heading", { level: 1, name: "Chicken karahi" })).toBeVisible()
  await other.close()
})

test("an edit after publishing shows when it was updated", async ({ page }) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  const id = await writeRecipe(page.request, "private")
  await page.goto(`/recipes/${id}`)
  await expect(page.getByRole("heading", { level: 1, name: "Chicken karahi" })).toBeVisible()
  await expect(page.getByText(/^Updated /)).toBeHidden()

  await page.getByRole("link", { name: "Edit" }).click()
  await page.getByLabel("Recipe name").fill("Karahi, Nani's way")
  await page.getByRole("button", { name: /^(Close|My Recipes)$/ }).click()

  await expect(page.getByRole("heading", { level: 1, name: "Karahi, Nani's way" })).toBeVisible()
  await expect(page.getByText(/^Updated /)).toBeVisible()
})

test("an owner deletes a Recipe, undoes it, and restores it from Recently deleted", async ({
  page,
  browser,
}) => {
  test.slow()
  await signInAsNewMember(page.request, "Aisha Khan")
  const id = await writeRecipe(page.request, "public")
  await page.goto(`/recipes/${id}`)

  // A Published Recipe asks first, then offers Undo.
  let menu = await openMenu(page)
  await menu.getByRole("button", { name: "Delete" }).click()
  let confirm = page.getByRole("dialog", { name: "Delete this recipe?" })
  await expect(confirm.getByText(/Recoverable for 30 days/)).toBeVisible()
  await confirm.getByRole("button", { name: "Delete" }).click()
  await expect(page).toHaveURL(/\/recipes$/)
  const toast = page.getByRole("status").filter({ hasText: "Recipe deleted" })
  await expect(toast).toBeVisible()
  await expect(page.getByRole("link", { name: /Chicken karahi/ })).toBeHidden()
  await toast.getByRole("button", { name: "Undo" }).click()
  await expect(page.getByRole("link", { name: /Chicken karahi/ })).toBeVisible()

  // Deleted again, it waits in Recently deleted and nobody else can open it.
  await page.goto(`/recipes/${id}`)
  menu = await openMenu(page)
  await menu.getByRole("button", { name: "Delete" }).click()
  confirm = page.getByRole("dialog", { name: "Delete this recipe?" })
  await confirm.getByRole("button", { name: "Delete" }).click()
  await expect(page).toHaveURL(/\/recipes$/)

  const other = await browser.newPage()
  await signInAsNewMember(other.request, "Bilal")
  await other.goto(`/recipes/${id}`)
  await expect(other.getByText("This Recipe isn't available")).toBeVisible()

  let deleted = await openRecentlyDeleted(page)
  const row = deleted.getByRole("listitem").filter({ hasText: "Chicken karahi" })
  await expect(row).toContainText("30 days left")
  await row.getByRole("button", { name: "Restore" }).click()
  await expect(row).toBeHidden()
  await page.goto("/recipes")
  await expect(page.getByRole("link", { name: /Chicken karahi/ })).toBeVisible()

  await other.reload()
  await expect(other.getByRole("heading", { level: 1, name: "Chicken karahi" })).toBeVisible()
  await other.close()

  // Delete forever erases it for good.
  const drafted = await writeRecipe(page.request, null, "Nani's biryani")
  await page.request.delete(`/api/recipes/${drafted}`)
  deleted = await openRecentlyDeleted(page)
  const biryani = deleted.getByRole("listitem").filter({ hasText: "Nani's biryani" })
  await biryani.getByRole("button", { name: "Delete forever" }).click()
  await page
    .getByRole("dialog", { name: "Delete forever?" })
    .getByRole("button", { name: "Delete forever" })
    .click()
  await expect(biryani).toBeHidden()
})

test("a Draft is deleted at once from the editor menu, with Undo", async ({ page }) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  await page.goto("/recipes/new")
  await page.getByLabel("Recipe name").fill("Nani's biryani")
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Step 2 of 6")).toBeVisible()

  const menu = await openMenu(page)
  await menu.getByRole("button", { name: "Delete" }).click()

  await expect(page).toHaveURL(/\/recipes$/)
  const toast = page.getByRole("status").filter({ hasText: "Recipe deleted" })
  await expect(toast).toBeVisible()
  await expect(page.getByRole("link", { name: /Nani's biryani/ })).toBeHidden()
  await toast.getByRole("button", { name: "Undo" }).click()
  await expect(page.getByRole("link", { name: /Nani's biryani/ })).toBeVisible()
})
