import { type APIRequestContext, expect, type Page, test } from "@playwright/test"

import { signInAsNewMember } from "./support.ts"

const publishable = {
  title: "Chicken karahi",
  description: "Friday nights at Nani's.",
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

const idOf = (body: unknown) => {
  if (typeof body !== "object" || body === null || !("id" in body)) {
    throw new Error(`unexpected response: ${JSON.stringify(body)}`)
  }
  return String(body.id)
}

/** Writes a publishable Draft through the API, returning its id. */
const createDraft = async (request: APIRequestContext) =>
  idOf(await (await request.post("/api/recipes", { data: publishable })).json())

/** Creates a Group through the API, returning its id and invite link path. */
const createGroup = async (request: APIRequestContext, name: string) => {
  const body: unknown = await (
    await request.post("/api/groups", { data: { name, description: "" } })
  ).json()
  if (typeof body !== "object" || body === null || !("inviteToken" in body)) {
    throw new Error(`unexpected response: ${JSON.stringify(body)}`)
  }
  return { id: idOf(body), join: `/join/${String(body.inviteToken)}` }
}

const newMember = async (page: Page, name: string) => {
  const other = await page.context().browser()?.newPage()
  if (other === undefined) throw new Error("no browser")
  await signInAsNewMember(other.request, name)
  return other
}

test("a family shares a Recipe through a Group", async ({ page }) => {
  await signInAsNewMember(page.request, "Aisha Khan")

  // Aisha starts a Group from the Groups tab.
  await page.goto("/groups")
  await expect(page.getByText("No groups yet.")).toBeVisible()
  await page.getByRole("button", { name: "New group" }).click()
  await page.getByLabel("Group name").fill("Khan family")
  await page.getByLabel("Description (optional)").fill("Sunday lunches")
  await page.getByRole("button", { name: "Create group" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Khan family" })).toBeVisible()
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex")
  const inviteLink = await page.getByRole("textbox", { name: "Invite link" }).inputValue()
  const join = new URL(inviteLink).pathname

  // Bilal opens the invite link and joins.
  const bilal = await newMember(page, "Bilal Khan")
  await bilal.goto(join)
  await expect(bilal.getByRole("heading", { name: "Khan family" })).toBeVisible()
  await expect(bilal.getByText("Sunday lunches")).toBeVisible()
  await expect(bilal.getByText("Group Admin: Aisha Khan · 1 member")).toBeVisible()
  await bilal.getByRole("button", { name: "Join" }).click()
  await expect(bilal.getByRole("heading", { level: 1, name: "Khan family" })).toBeVisible()
  const members = bilal.getByRole("list", { name: "Members" })
  await expect(members.getByRole("link")).toHaveText(["Aisha Khan", "Bilal Khan"])

  // Aisha publishes a Recipe to the Group from the Visibility picker.
  const recipeId = await createDraft(page.request)
  await page.goto(`/recipes/${recipeId}/edit?screen=review`)
  await page.getByRole("radio", { name: /Groups/ }).check()
  await page.getByRole("button", { name: "Publish to groups" }).click()
  await expect(page.getByText("Choose at least one group")).toBeVisible()
  await page.getByRole("checkbox", { name: "Khan family" }).check()
  await page.getByRole("button", { name: "Publish to groups" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Chicken karahi" })).toBeVisible()

  // Bilal sees the Group card on /groups with description, member count, and shared recipe count.
  await bilal.goto("/groups")
  const groupCard = bilal.getByRole("link", { name: /Khan family/ })
  await expect(groupCard).toContainText("Sunday lunches")
  await expect(groupCard).toContainText("2 members")
  await expect(groupCard).toContainText("1 recipe")
  await groupCard.click()

  // Bilal finds it on the Group Page and opens it.
  const shared = bilal.getByRole("list", { name: "Shared recipes" })
  await shared.getByRole("link", { name: "Chicken karahi" }).click()
  await expect(bilal.getByRole("heading", { level: 1, name: "Chicken karahi" })).toBeVisible()

  // Chris, in no Group, is told he has no access.
  const chris = await newMember(page, "Chris")
  await chris.goto(`/recipes/${recipeId}`)
  await expect(chris.getByText("You don't have access to this Recipe")).toBeVisible()
  await expect(chris.getByText("Brown the chicken.")).toBeHidden()

  await bilal.close()
  await chris.close()
})

test("a logged-out visitor sees who invited them, then signs in to join", async ({
  page,
  browser,
}) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  const group = await createGroup(page.request, "Khan family")
  const visitor = await browser.newPage()

  await visitor.goto(group.join)

  await expect(visitor.getByRole("heading", { name: "Khan family" })).toBeVisible()
  await expect(visitor.getByText("Group Admin: Aisha Khan · 1 member")).toBeVisible()
  await visitor.getByRole("button", { name: "Join" }).click()
  await expect(visitor).toHaveURL(/\/sign-in\?redirect=/)
  await visitor.close()
})

test("the Group Admin removes a member, resetting the invite link by default", async ({ page }) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  const group = await createGroup(page.request, "Khan family")
  const bilal = await newMember(page, "Bilal Khan")
  await bilal.request.post(`/api/invites/${group.join.split("/").at(-1)}/join`)
  await page.goto(`/groups/${group.id}`)
  const oldLink = await page.getByRole("textbox", { name: "Invite link" }).inputValue()

  await page.getByRole("button", { name: "Remove Bilal Khan" }).click()
  const sheet = page.getByRole("dialog", { name: "Remove Bilal Khan?" })
  await expect(sheet.getByRole("checkbox", { name: "Also reset the invite link" })).toBeChecked()
  await sheet.getByRole("button", { name: "Remove" }).click()

  await expect(page.getByRole("list", { name: "Members" }).getByRole("link")).toHaveText([
    "Aisha Khan",
  ])
  await expect(page.getByRole("textbox", { name: "Invite link" })).not.toHaveValue(oldLink)
  await bilal.goto(`/groups/${group.id}`)
  await expect(bilal.getByText("This group isn't available")).toBeVisible()
  await bilal.close()
})

test("the Group Admin deletes the Group only after typing its name", async ({ page }) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  const group = await createGroup(page.request, "Khan family")
  await page.goto(`/groups/${group.id}`)

  await page.getByRole("button", { name: "Delete group" }).click()
  const sheet = page.getByRole("dialog", { name: "Delete Khan family?" })
  const confirm = sheet.getByRole("button", { name: "Delete group" })
  await expect(confirm).toBeDisabled()
  await sheet.getByLabel("Type the group's name to confirm").fill("Khan family")
  await confirm.click()

  await expect(page).toHaveURL(/\/groups$/)
  await expect(page.getByText("No groups yet.")).toBeVisible()
})
