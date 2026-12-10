import { describe, expect, it } from "vitest"

import { setup } from "./harness.ts"
import {
  createDraft,
  createPublished,
  ingredient,
  json,
  newRecipe,
  open,
  publishableRecipe,
  type RecipeContentJson,
  type RecipeDetailJson,
  type RecipeJson,
  save,
  step,
} from "./recipes.ts"

describe("Writing a Draft", () => {
  it("a Member keeps a half-finished Recipe as a Draft", async () => {
    const { signUpWithGoogle, call } = setup()
    const aisha = await signUpWithGoogle({ name: "Aisha Khan" })

    const res = await call("/api/recipes", {
      as: aisha,
      method: "POST",
      ...json(newRecipe({ title: "Nani's biryani" })),
    })

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      title: "Nani's biryani",
      ownerId: aisha,
      state: "draft",
      visibility: null,
      version: 1,
    })
  })

  it("a Draft takes any edit, even one breaking every Publish Check", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha, publishableRecipe())

    const res = await save(
      api,
      aisha,
      draft,
      newRecipe({ title: "a".repeat(81), steps: [step("a".repeat(300))] }),
    )

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ state: "draft", version: draft.version + 1 })
  })

  it("keeps everything the Member wrote", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const content = publishableRecipe({
      ingredientSections: [{ id: "garnish", name: "For the garnish" }],
      ingredients: [
        ingredient("chicken", { quantity: { amount: 0.5, upTo: null }, unit: "kg" }),
        ingredient("green chillies", { quantity: { amount: 2, upTo: 3 }, optional: true }),
        ingredient("coriander", { sectionId: "garnish", unit: "bunch", note: "chopped" }),
      ],
    })

    const draft = await createDraft(api, aisha, content)
    const read = await (await open(api, aisha, draft.id)).json<RecipeDetailJson>()

    expect(read.recipe).toMatchObject(content)
  })

  it("trims what the Member typed", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })

    const draft = await createDraft(
      api,
      aisha,
      newRecipe({ title: "  Karahi ", ingredients: [ingredient(" salt ", { note: " a pinch " })] }),
    )

    expect(draft).toMatchObject({
      title: "Karahi",
      ingredients: [{ name: "salt", note: "a pinch" }],
    })
  })

  const refused: ReadonlyArray<[string, Partial<RecipeContentJson>]> = [
    ["a unit off the fixed list", { ingredients: [ingredient("milk", { unit: "pint" })] }],
    ["a Total Time that is not a preset", { totalTime: 50 }],
    ["a Yield of 0", { yield: { count: 0, noun: "servings" } }],
    ["a Yield over 99", { yield: { count: 100, noun: "servings" } }],
    ["a Yield of 1.5", { yield: { count: 1.5, noun: "servings" } }],
    [
      "a range that goes down",
      { ingredients: [ingredient("eggs", { quantity: { amount: 3, upTo: 2 } })] },
    ],
    [
      "a quantity of zero",
      { ingredients: [ingredient("eggs", { quantity: { amount: 0, upTo: null } })] },
    ],
  ]

  it.each(refused)("refuses %s", async (_, change) => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })

    const res = await api.call("/api/recipes", {
      as: aisha,
      method: "POST",
      ...json(newRecipe(change)),
    })

    expect(res.status).toBe(400)
  })

  it("an out-of-date save is refused with the latest version", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha, newRecipe({ title: "Karahi" }))
    await save(api, aisha, draft, newRecipe({ title: "From the phone" }))

    const res = await save(api, aisha, draft, newRecipe({ title: "From the laptop" }))

    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({
      _tag: "StaleRecipe",
      latest: { title: "From the phone", version: draft.version + 1 },
    })
  })
})

describe("Draft privacy", () => {
  it("the owner opens their own Draft, with themselves as author", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha, newRecipe({ title: "Karahi" }))

    const res = await open(api, aisha, draft.id)

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      recipe: { id: draft.id, title: "Karahi", state: "draft" },
      author: { id: aisha, displayName: "Aisha Khan" },
    })
  })

  it("anyone else gets the same answer as for a Recipe that doesn't exist", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const draft = await createDraft(api, aisha, publishableRecipe())

    const draftRes = await open(api, bilal, draft.id)
    const missingRes = await open(api, bilal, "no-such-recipe")

    expect(draftRes.status).toBe(404)
    expect(await draftRes.json()).toEqual({ _tag: "RecipeNotAvailable" })
    expect(missingRes.status).toBe(404)
    expect(await missingRes.json()).toEqual({ _tag: "RecipeNotAvailable" })
  })

  it("nobody else can change it", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const draft = await createDraft(api, aisha, newRecipe({ title: "Karahi" }))

    const res = await save(api, bilal, draft, newRecipe({ title: "Mine now" }))

    expect(res.status).toBe(404)
    const after = await (await open(api, aisha, draft.id)).json<RecipeDetailJson>()
    expect(after.recipe.title).toBe("Karahi")
  })

  it("needs a signed-in Member", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha, newRecipe({ title: "Karahi" }))

    expect((await open(api, undefined, draft.id)).status).toBe(401)
    expect((await api.call("/api/me/recipes")).status).toBe(401)
    expect((await api.call("/api/recipes", { method: "POST", ...json(newRecipe()) })).status).toBe(
      401,
    )
  })
})

describe("Published Recipes", () => {
  it("a Public Recipe opens for every Member, with its author", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const recipe = await createPublished(api, aisha, "public")

    const res = await open(api, bilal, recipe.id)

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      recipe: { id: recipe.id, title: "Chicken karahi", state: "published" },
      author: { id: aisha, displayName: "Aisha Khan" },
    })
  })

  it("a Private Recipe isn't available to anyone else", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const recipe = await createPublished(api, aisha, "private")

    const res = await open(api, bilal, recipe.id)

    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ _tag: "RecipeNotAvailable" })
  })
})

describe("My Recipes", () => {
  it("lists Drafts and Published Recipes, most recently edited first", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    await api.clock.setTime(Date.UTC(2027, 0, 1))
    const karahi = await createDraft(api, aisha, newRecipe({ title: "Karahi" }))
    await api.clock.adjust("1 hour")
    await createPublished(api, aisha, "private", publishableRecipe({ title: "Nihari" }))
    await api.clock.adjust("1 hour")
    await save(api, aisha, karahi, newRecipe({ title: "Chicken karahi" }))

    const res = await api.call("/api/me/recipes", { as: aisha })

    expect(res.status).toBe(200)
    const { recipes } = await res.json<{ recipes: ReadonlyArray<RecipeJson> }>()
    expect(recipes.map(({ title, state }) => ({ title, state }))).toEqual([
      { title: "Chicken karahi", state: "draft" },
      { title: "Nihari", state: "published" },
    ])
  })

  it("never shows another Member's Recipes", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    await createDraft(api, aisha, newRecipe({ title: "Karahi" }))

    const res = await api.call("/api/me/recipes", { as: bilal })

    expect(await res.json()).toEqual({ recipes: [], nextCursor: null })
  })

  it("pages through a long notebook", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    await api.clock.setTime(Date.UTC(2027, 0, 1))
    for (let i = 1; i <= 52; i++) {
      // One at a time: each Draft is written a minute after the last.
      // oxlint-disable-next-line no-await-in-loop
      await createDraft(api, aisha, newRecipe({ title: `Recipe ${i}` }))
      // oxlint-disable-next-line no-await-in-loop
      await api.clock.adjust("1 minute")
    }

    const first = await (
      await api.call("/api/me/recipes", { as: aisha })
    ).json<{
      recipes: ReadonlyArray<RecipeJson>
      nextCursor: string
    }>()
    const second = await (
      await api.call(`/api/me/recipes?cursor=${encodeURIComponent(first.nextCursor)}`, {
        as: aisha,
      })
    ).json<{ recipes: ReadonlyArray<RecipeJson>; nextCursor: string | null }>()

    expect(first.recipes).toHaveLength(50)
    expect(first.recipes[0]?.title).toBe("Recipe 52")
    expect(second.recipes.map(({ title }) => title)).toEqual(["Recipe 2", "Recipe 1"])
    expect(second.nextCursor).toBeNull()
  })
})
