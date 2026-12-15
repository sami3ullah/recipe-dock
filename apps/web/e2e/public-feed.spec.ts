import { type APIRequestContext, expect, test } from "@playwright/test"

import { signInAsNewMember } from "./support.ts"

const publishable = (title: string) => ({
  title,
  description: "Slow-simmered family favourite.",
  yield: { count: 4, noun: "servings" },
  totalTime: 60,
  ingredientSections: [],
  ingredients: [
    {
      id: "ing-1",
      sectionId: null,
      quantity: null,
      unit: null,
      name: "secret-saffron-strands",
      note: "",
      optional: false,
      linkedRecipeId: null,
    },
  ],
  steps: [{ id: "step-1", text: "secret-simmer-instruction", ingredients: [] }],
})

const idOf = (body: unknown) => {
  if (typeof body !== "object" || body === null || !("id" in body)) {
    throw new Error(`unexpected response: ${JSON.stringify(body)}`)
  }
  return String(body.id)
}

const createDraft = async (request: APIRequestContext, title: string) =>
  idOf(await (await request.post("/api/recipes", { data: publishable(title) })).json())

const createGroup = async (request: APIRequestContext, name: string) =>
  idOf(await (await request.post("/api/groups", { data: { name, description: "" } })).json())

test("Public Feed, logged-out teaser, sitemap, narrowing confirm and Share Links", async ({
  page,
  browser,
}) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  await page.request.patch("/api/me", { data: { displayName: "Aisha Khan", country: "PK" } })
  const groupId = await createGroup(page.request, "Khan family")
  const title = `Nani Biryani ${crypto.randomUUID().slice(0, 6)}`
  const recipeId = await createDraft(page.request, title)

  // Publish as Public from the review screen; verify the Google disclosure.
  await page.goto(`/recipes/${recipeId}/edit?screen=review`)
  await expect(page.getByText(/Can appear on Google/i)).toBeVisible()
  await page.getByLabel(/Public/i).check()
  await page.getByRole("button", { name: "Publish publicly" }).click()
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible()
  await expect(page.getByRole("button", { name: "Copy share link" })).toBeVisible()

  // Member B sees it on Explore (which is noindex), likes and comments on it.
  const bilal = await browser.newPage()
  await signInAsNewMember(bilal.request, "Bilal Khan")
  const exploreRes = await bilal.goto("/explore")
  expect(exploreRes?.headers()["x-robots-tag"]).toBe("noindex")
  await expect(bilal.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex")
  await expect(bilal.getByRole("link", { name: title })).toBeVisible()
  await bilal.request.put(`/api/recipes/${recipeId}/like`)
  await bilal.request.post(`/api/recipes/${recipeId}/comments`, {
    data: { text: "secret-comment-text", parentId: null },
  })

  // Logged-out visitor opens the Share Link and sees the server-rendered teaser.
  const visitor = await browser.newPage()
  const teaserRes = await visitor.goto(`/recipes/${recipeId}`)
  expect(teaserRes?.status()).toBe(200)
  if (process.env["E2E_BASE_URL"] === undefined) {
    expect(teaserRes?.headers()["x-robots-tag"]).toBeUndefined()
  }
  await expect(visitor.getByRole("heading", { level: 1, name: title })).toBeVisible()
  await expect(visitor.getByText("Slow-simmered family favourite.")).toBeVisible()
  await expect(visitor.getByText("by Aisha Khan · Pakistan")).toBeVisible()
  await expect(visitor.getByText("1 hour")).toBeVisible()
  await expect(visitor.getByText("1 like")).toBeVisible()
  await expect(visitor.getByText("1 comment")).toBeVisible()
  await expect(visitor.getByRole("link", { name: "Privacy" })).toBeVisible()
  await expect(visitor.getByRole("link", { name: "Terms" })).toBeVisible()
  const html = await visitor.content()
  expect(html).not.toContain("secret-saffron-strands")
  expect(html).not.toContain("secret-simmer-instruction")
  expect(html).not.toContain("secret-comment-text")

  // CTA leads to /sign-in with redirect back to the full Recipe.
  await visitor.getByRole("link", { name: "Sign in to read the whole recipe" }).click()
  await expect(visitor).toHaveURL(
    new RegExp(`/sign-in\\?redirect=${encodeURIComponent(`/recipes/${recipeId}`)}`),
  )

  // Sitemap lists the Public Recipe.
  const sitemapRes = await visitor.request.get("/sitemap.xml")
  expect(sitemapRes.status()).toBe(200)
  expect(await sitemapRes.text()).toContain(`/recipes/${recipeId}`)

  // Aisha narrows Public -> Group: sees one confirm about who loses access.
  await page.goto(`/recipes/${recipeId}/edit?screen=review`)
  await page.getByLabel(/Groups/i).check()
  await page.getByLabel("Khan family").check()
  await page.getByRole("button", { name: "Done", exact: true }).click()
  await expect(page.getByText("Limit this recipe to Groups?")).toBeVisible()
  await expect(page.getByText(/will lose access at once/i)).toBeVisible()
  await page.getByRole("button", { name: "Update sharing" }).click()
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible()

  // Narrowing takes effect immediately: Bilal sees "You don't have access", logged-out sees 410 Gone.
  await bilal.goto(`/recipes/${recipeId}`)
  await expect(bilal.getByText("You don't have access to this Recipe")).toBeVisible()
  const goneRes = await visitor.goto(`/recipes/${recipeId}`)
  expect(goneRes?.status()).toBe(410)

  // Logged-out visitor to a never-Public Group Recipe signs in first, then sees "You don't have access".
  const groupOnlyId = await createDraft(page.request, "Secret Family Daal")
  const pubRes = await page.request.post(`/api/recipes/${groupOnlyId}/publish`, {
    data: { baseVersion: 1, visibility: "group", groupIds: [groupId] },
  })
  expect(pubRes.ok()).toBe(true)

  await visitor.goto(`/recipes/${groupOnlyId}`)
  await expect(visitor).toHaveURL(
    new RegExp(`/sign-in\\?redirect=${encodeURIComponent(`/recipes/${groupOnlyId}`)}`),
  )

  await bilal.close()
  await visitor.close()
})
