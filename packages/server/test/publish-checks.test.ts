import { describe, expect, it } from "vitest"

import { setup } from "./harness.ts"
import {
  type ChecklistJson,
  createDraft,
  createPublished,
  failingChecks,
  ingredient,
  newRecipe,
  open,
  publish,
  publishableRecipe,
  type RecipeContentJson,
  type RecipeDetailJson,
  save,
  step,
} from "./recipes.ts"

describe("Publishing", () => {
  it("a Recipe that passes every Publish Check is published with the chosen Visibility", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    await api.clock.setTime(Date.UTC(2027, 0, 1))
    const draft = await createDraft(api, aisha, publishableRecipe())
    await api.clock.adjust("1 hour")

    const res = await publish(api, aisha, draft, "public")

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      state: "published",
      visibility: "public",
      version: draft.version + 1,
      firstPublishedAt: Date.UTC(2027, 0, 1, 1),
      firstPublicAt: Date.UTC(2027, 0, 1, 1),
      updatedAt: Date.UTC(2027, 0, 1, 1),
    })
  })

  it("a Private Recipe has a first-published time but has never been Public", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    await api.clock.setTime(Date.UTC(2027, 0, 1))

    const published = await createPublished(api, aisha, "private")

    expect(published).toMatchObject({
      state: "published",
      visibility: "private",
      firstPublishedAt: Date.UTC(2027, 0, 1),
      firstPublicAt: null,
    })
  })

  it("returns the whole checklist, and the Recipe stays a Draft, when checks fail", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha, newRecipe({ title: "Karahi" }))

    const res = await publish(api, aisha, draft)

    expect(res.status).toBe(422)
    expect(await res.json<ChecklistJson>()).toEqual({
      _tag: "PublishChecksFailed",
      checklist: [
        { check: "title", passed: true },
        { check: "yield", passed: false },
        { check: "totalTime", passed: false },
        { check: "ingredients", passed: false },
        { check: "steps", passed: false },
        { check: "links", passed: true },
        { check: "limits", passed: true },
        { check: "original", passed: true },
      ],
    })
    const after = await (await open(api, aisha, draft.id)).json<RecipeDetailJson>()
    expect(after.recipe).toMatchObject({ state: "draft", version: draft.version })
  })

  it("only the owner can publish", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const draft = await createDraft(api, aisha, publishableRecipe())

    const res = await publish(api, bilal, draft)

    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ _tag: "RecipeNotAvailable" })
  })

  it("publishing an out-of-date version is refused with the latest", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha, publishableRecipe())
    await save(api, aisha, draft, publishableRecipe({ title: "Changed elsewhere" }))

    const res = await publish(api, aisha, draft)

    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({
      _tag: "StaleRecipe",
      latest: { title: "Changed elsewhere", state: "draft" },
    })
  })
})

describe("Publish Checks", () => {
  const breaking: ReadonlyArray<[string, string, Partial<RecipeContentJson>]> = [
    ["1: a title is present", "title", { title: "   " }],
    ["1: the title is up to 80 characters", "title", { title: "a".repeat(81) }],
    ["2: a Yield is present", "yield", { yield: null }],
    ["3: a Total Time is present", "totalTime", { totalTime: null }],
    ["4: there is at least one Ingredient", "ingredients", { ingredients: [] }],
    ["4: each Ingredient has a name", "ingredients", { ingredients: [ingredient(" ")] }],
    ["5: there is at least one Step", "steps", { steps: [] }],
    ["5: each Step is non-empty", "steps", { steps: [step("Fry."), step("  ")] }],
    ["5: each Step is up to 250 characters", "steps", { steps: [step("a".repeat(251))] }],
    ["7: the description is up to 200 characters", "limits", { description: "a".repeat(201) }],
    [
      "7: each Ingredient name is up to 80 characters",
      "limits",
      { ingredients: [ingredient("a".repeat(81))] },
    ],
    [
      "7: each Ingredient note is up to 60 characters",
      "limits",
      { ingredients: [ingredient("salt", { note: "a".repeat(61) })] },
    ],
    [
      "7: there are at most 60 Ingredients",
      "limits",
      { ingredients: Array.from({ length: 61 }, (_, i) => ingredient(`spice ${i}`)) },
    ],
    [
      "7: there are at most 60 Steps",
      "limits",
      { steps: Array.from({ length: 61 }, (_, i) => step(`Stir ${i}.`)) },
    ],
    [
      "7: there are at most 10 Ingredient Sections",
      "limits",
      {
        ingredientSections: Array.from({ length: 11 }, (_, i) => ({
          id: `sec-${i}`,
          name: `Part ${i}`,
        })),
      },
    ],
  ]

  it.each(breaking)("%s", async (_, check, change) => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha, publishableRecipe(change))

    const res = await publish(api, aisha, draft)

    expect(res.status).toBe(422)
    expect(await failingChecks(res)).toEqual([check])
  })

  it.each([
    ["a title of exactly 80 characters", { title: "a".repeat(80) }],
    ["a Step of exactly 250 characters", { steps: [step("a".repeat(250))] }],
    ["no description", { description: "" }],
    ["an Ingredient with no quantity or unit", { ingredients: [ingredient("salt")] }],
  ])("pass with %s", async (_, change) => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha, publishableRecipe(change))

    expect((await publish(api, aisha, draft)).status).toBe(200)
  })
})

describe("Editing a Published Recipe", () => {
  it("a valid edit goes live on save", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const recipe = await createPublished(api, aisha, "public")

    const res = await save(api, aisha, recipe, publishableRecipe({ title: "Karahi" }))

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ state: "published", title: "Karahi" })
    const seen = await (await open(api, bilal, recipe.id)).json<RecipeDetailJson>()
    expect(seen.recipe.title).toBe("Karahi")
  })

  it("an edit that fails a Publish Check is refused, and the Recipe stays as it was", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const recipe = await createPublished(api, aisha, "public")

    const res = await save(api, aisha, recipe, publishableRecipe({ steps: [] }))

    expect(res.status).toBe(422)
    expect(await failingChecks(res)).toEqual(["steps"])
    const after = await (await open(api, aisha, recipe.id)).json<RecipeDetailJson>()
    expect(after.recipe).toMatchObject({ state: "published", version: recipe.version })
    expect(after.recipe.steps).toHaveLength(2)
  })
})

const suggested = async (api: ReturnType<typeof setup>, as: string, id: string) =>
  (await (await open(api, as, id)).json<RecipeDetailJson>()).suggestedVisibility

describe("Who can see it?", () => {
  it("is preselected Private for a Member's first publish", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha, publishableRecipe())

    expect(await suggested(api, aisha, draft.id)).toBe("private")
  })

  it("is preselected to the Member's last-used choice after that", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    await api.clock.setTime(Date.UTC(2027, 0, 1))
    await createPublished(api, aisha, "private")
    await api.clock.adjust("1 hour")
    await createPublished(api, aisha, "public")
    const draft = await createDraft(api, aisha, publishableRecipe())

    expect(await suggested(api, aisha, draft.id)).toBe("public")
  })

  it("is not suggested to anyone but the owner", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const recipe = await createPublished(api, aisha, "public")

    expect(await suggested(api, bilal, recipe.id)).toBeNull()
  })
})
