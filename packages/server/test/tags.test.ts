import { describe, expect, it } from "vitest"

import { setup } from "./harness.ts"
import {
  createDraft,
  createPublished,
  newRecipe,
  publish,
  publishableRecipe,
  type RecipeJson,
  save,
} from "./recipes.ts"

interface TagSuggestionsJson {
  readonly suggested: ReadonlyArray<string>
  readonly yours: ReadonlyArray<string>
}

describe("Tags", () => {
  it("are kept trimmed and lowercased", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })

    const draft = await createDraft(api, aisha, newRecipe({ tags: ["  Spicy ", "Eid Special"] }))

    expect(draft.tags).toEqual(["spicy", "eid special"])
  })

  it.each([
    ["longer than 30 characters", ["a".repeat(31)]],
    ["more than 10", Array.from({ length: 11 }, (_, i) => `tag ${i}`)],
    ["the same Tag twice", ["spicy", "SPICY"]],
    ["an empty Tag", ["  "]],
  ])("are refused when %s", async (_, tags) => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha)

    expect((await save(api, aisha, draft, newRecipe({ tags }))).status).toBe(400)
  })

  it("never block publishing", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha, publishableRecipe({ tags: [] }))

    expect((await publish(api, aisha, draft)).status).toBe(200)
  })

  it("the short suggested list is offered to everyone", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })

    const res = await api.call("/api/me/tags", { as: aisha })

    expect(res.status).toBe(200)
    expect(await res.json<TagSuggestionsJson>()).toEqual({
      suggested: [
        "spicy",
        "sweet",
        "vegetarian",
        "quick",
        "dessert",
        "snack",
        "baking",
        "drink",
        "festive",
        "everyday",
      ],
      yours: [],
    })
  })

  it("Tags a Member wrote are suggested only to that Member", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ tags: ["spicy", "nani's kitchen"] }),
    )
    await createDraft(api, aisha, newRecipe({ tags: ["eid", "nani's kitchen"] }))

    const mine = await (await api.call("/api/me/tags", { as: aisha })).json<TagSuggestionsJson>()
    const theirs = await (await api.call("/api/me/tags", { as: bilal })).json<TagSuggestionsJson>()

    expect(mine.yours.toSorted()).toEqual(["eid", "nani's kitchen"])
    expect(theirs.yours).toEqual([])
  })

  it("survive a save untouched", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha, newRecipe({ tags: ["quick"] }))

    const saved = await (
      await save(api, aisha, draft, newRecipe({ title: "Toast", tags: ["quick"] }))
    ).json<RecipeJson>()

    expect(saved.tags).toEqual(["quick"])
  })
})
