import { describe, expect, it } from "vitest"

import { setup } from "./harness.ts"
import {
  createDraft,
  createPublished,
  newRecipe,
  open,
  publish,
  publishableRecipe,
  type RecipeDetailJson,
  type RecipeJson,
  save,
  step,
  tip,
} from "./recipes.ts"

describe("Tips and Warnings", () => {
  it("sit under a Step or on the whole Recipe, in the owner's order", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const content = publishableRecipe({
      steps: [
        step("Brown the chicken in hot oil.", {
          tips: [tip("Don't crowd the pan."), tip("The oil spits, stand back.", "warning")],
        }),
        step("Add tomatoes and cook down."),
      ],
      tips: [tip("Use a heavy karahi if you have one.")],
    })

    const draft = await createDraft(api, aisha, content)
    const { recipe } = await (await open(api, aisha, draft.id)).json<RecipeDetailJson>()

    expect(recipe.steps.map(({ tips }) => tips)).toEqual([content.steps[0]?.tips, []])
    expect(recipe.tips).toEqual(content.tips)
  })

  it("empty Tips are dropped on save", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha, newRecipe())

    const res = await save(
      api,
      aisha,
      draft,
      newRecipe({
        steps: [step("Stir.", { tips: [tip("  "), tip("Keep stirring.")] })],
        tips: [tip("", "warning")],
      }),
    )

    const saved = await res.json<RecipeJson>()
    expect(saved.steps[0]?.tips?.map(({ text }) => text)).toEqual(["Keep stirring."])
    expect(saved.tips).toEqual([])
  })

  it("a Tip longer than 200 characters is refused", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha, newRecipe())

    const res = await save(api, aisha, draft, newRecipe({ tips: [tip("a".repeat(201))] }))

    expect(res.status).toBe(400)
  })

  it("never block publishing", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha, publishableRecipe({ tips: [] }))

    expect((await publish(api, aisha, draft)).status).toBe(200)
  })

  it("Recipes written before Tips existed read with none", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const { tips: _, ...withoutTips } = publishableRecipe()

    const recipe = await createPublished(api, aisha, "private", withoutTips)

    expect(recipe.tips).toEqual([])
    expect(recipe.steps.every(({ tips }) => tips?.length === 0)).toBe(true)
  })
})
