import { describe, expect, it } from "vitest"

import { failingChecks, publishChecks, tagLimits, tipLimits } from "../src/index.ts"

const validRecipe = () => ({
  title: "Tomato Soup",
  description: "Simple weeknight soup.",
  yield: { count: 4, noun: "servings" },
  totalTime: 30,
  ingredientSections: [],
  ingredients: [{ name: "Tomatoes", note: "", linkedRecipeId: null }],
  steps: [{ text: "Simmer tomatoes for 20 minutes.", tips: [] as Array<{ text: string }> }],
  tips: [] as Array<{ text: string }>,
  tags: [] as Array<string>,
})

describe("publishChecks — Check 7 (limits) for Tags and Tips", () => {
  it("passes when tags and tips are within limits", () => {
    const recipe = {
      ...validRecipe(),
      tags: Array.from({ length: tagLimits.count }, (_, i) => `tag-${i}`),
      tips: [{ text: "a".repeat(tipLimits.text) }],
      steps: [{ text: "Simmer.", tips: [{ text: "b".repeat(tipLimits.text) }] }],
    }
    expect(failingChecks(publishChecks(recipe))).toEqual([])
  })

  it("fails limits when tag count exceeds tagLimits.count", () => {
    const recipe = {
      ...validRecipe(),
      tags: Array.from({ length: tagLimits.count + 1 }, (_, i) => `tag-${i}`),
    }
    expect(failingChecks(publishChecks(recipe))).toEqual(["limits"])
  })

  it("fails limits when a tag length exceeds tagLimits.length", () => {
    const recipe = {
      ...validRecipe(),
      tags: ["x".repeat(tagLimits.length + 1)],
    }
    expect(failingChecks(publishChecks(recipe))).toEqual(["limits"])
  })

  it("fails limits when a Recipe-level tip exceeds tipLimits.text", () => {
    const recipe = {
      ...validRecipe(),
      tips: [{ text: "a".repeat(tipLimits.text + 1) }],
    }
    expect(failingChecks(publishChecks(recipe))).toEqual(["limits"])
  })

  it("fails limits when a Step-level tip exceeds tipLimits.text", () => {
    const recipe = {
      ...validRecipe(),
      steps: [{ text: "Simmer.", tips: [{ text: "b".repeat(tipLimits.text + 1) }] }],
    }
    expect(failingChecks(publishChecks(recipe))).toEqual(["limits"])
  })
})
