import { describe, expect, it } from "vitest"

import {
  mapAiOutputToDraft,
  nextUtcMidnightMs,
  roundTotalTimeMinutes,
} from "../src/import-mapping.ts"

describe("roundTotalTimeMinutes", () => {
  it("rounds positive durations up to the next Total Time preset", () => {
    expect(roundTotalTimeMinutes(1)).toBe(15)
    expect(roundTotalTimeMinutes(15)).toBe(15)
    expect(roundTotalTimeMinutes(16)).toBe(30)
    expect(roundTotalTimeMinutes(30)).toBe(30)
    expect(roundTotalTimeMinutes(40)).toBe(45)
    expect(roundTotalTimeMinutes(50)).toBe(60)
    expect(roundTotalTimeMinutes(75)).toBe(120)
    expect(roundTotalTimeMinutes(120)).toBe(120)
    expect(roundTotalTimeMinutes(150)).toBe(180)
    expect(roundTotalTimeMinutes(300)).toBe(180)
  })

  it("returns null when absent or non-positive", () => {
    expect(roundTotalTimeMinutes(null)).toBeNull()
    expect(roundTotalTimeMinutes(0)).toBeNull()
    expect(roundTotalTimeMinutes(-10)).toBeNull()
  })
})

describe("nextUtcMidnightMs", () => {
  it("returns the next 00:00 UTC after nowMs", () => {
    const t = Date.UTC(2026, 11, 8, 14, 30, 0)
    expect(nextUtcMidnightMs(t)).toBe(Date.UTC(2026, 11, 9, 0, 0, 0))
  })

  it("advances a full day when already at 00:00 UTC", () => {
    const midnight = Date.UTC(2026, 11, 8, 0, 0, 0)
    expect(nextUtcMidnightMs(midnight)).toBe(Date.UTC(2026, 11, 9, 0, 0, 0))
  })
})

describe("mapAiOutputToDraft", () => {
  it("maps units to the fixed list and keeps unknown units in the note", () => {
    const result = mapAiOutputToDraft({
      isRecipe: true,
      recipes: [
        {
          title: "Nani's Dal",
          description: "Comforting lentil stew",
          yieldCount: 4,
          yieldNoun: "servings",
          totalTimeMinutes: 35,
          ingredients: [
            {
              section: "For the dal",
              name: "red lentils",
              quantity: "1 1/2",
              unit: "cups",
              note: "washed",
              optional: false,
            },
            {
              section: "For the dal",
              name: "butter",
              quantity: "2",
              unit: "sticks",
              note: "melted",
              optional: false,
            },
            {
              section: "For the tempering",
              name: "kalonji",
              originalName: "kalonji",
              englishName: "nigella seeds",
              quantity: "1",
              unit: "teaspoon",
              note: "",
              optional: true,
            },
          ],
          steps: [
            {
              text: "Simmer the red lentils with water until tender.",
              ingredientIndices: [0],
            },
            {
              text: "Do not let the kalonji burn in the hot oil.",
              ingredientIndices: [2],
            },
            {
              text: "Pour the tempering over the dal and serve.",
              ingredientIndices: [2],
            },
          ],
          tips: [
            {
              kind: "dont",
              text: "Do not let the kalonji burn in the hot oil.",
              appliesToStep: 3,
            },
            {
              kind: "tip",
              text: "Soak the lentils for 20 minutes first.",
              appliesToStep: null,
            },
          ],
          suggestedTags: ["spicy", "everyday", "not-a-real-tag"],
        },
      ],
    })

    expect(result.kind).toBe("recipe")
    if (result.kind !== "recipe") return

    const { content, suggestedTags } = result
    expect(content.title).toBe("Nani's Dal")
    expect(content.yield).toEqual({ count: 4, noun: "servings" })
    expect(content.totalTime).toBe(45)

    // Ingredient sections created in order
    expect(content.ingredientSections.map((s) => s.name)).toEqual([
      "For the dal",
      "For the tempering",
    ])
    const dalSec = content.ingredientSections[0]!.id
    const tempSec = content.ingredientSections[1]!.id

    // Known unit mapped
    expect(content.ingredients[0]).toMatchObject({
      sectionId: dalSec,
      quantity: { amount: 1.5, upTo: null },
      unit: "cup",
      name: "red lentils",
      note: "washed",
    })

    // Unknown unit ("sticks") becomes unit: null with original wording preserved in note
    expect(content.ingredients[1]).toMatchObject({
      sectionId: dalSec,
      quantity: { amount: 2, upTo: null },
      unit: null,
      name: "butter",
      note: "sticks, melted",
    })

    // Untranslatable name keeps original word in brackets
    expect(content.ingredients[2]).toMatchObject({
      sectionId: tempSec,
      quantity: { amount: 1, upTo: null },
      unit: "tsp",
      name: "kalonji (nigella seeds)",
      optional: true,
    })

    // Step duplicating a Tip is dropped; remaining step keeps its linked ingredients & tip
    expect(content.steps).toHaveLength(2)
    expect(content.steps[0]!.text).toBe("Simmer the red lentils with water until tender.")
    expect(content.steps[0]!.ingredients).toEqual([
      { ingredientId: content.ingredients[0]!.id, amount: null },
    ])
    expect(content.steps[1]!.text).toBe("Pour the tempering over the dal and serve.")
    expect(content.steps[1]!.ingredients).toEqual([
      { ingredientId: content.ingredients[2]!.id, amount: null },
    ])
    expect(content.steps[1]!.tips).toMatchObject([
      { kind: "warning", text: "Do not let the kalonji burn in the hot oil." },
    ])

    // Recipe-level Tip
    expect(content.tips).toMatchObject([
      { kind: "advice", text: "Soak the lentils for 20 minutes first." },
    ])

    // Tags are NEVER applied directly; only returned as suggestions from the fixed list
    expect(content.tags).toEqual([])
    expect(suggestedTags).toEqual(["spicy", "everyday"])
  })

  it("returns not_a_recipe when isRecipe is false or no recipes are found", () => {
    expect(mapAiOutputToDraft({ isRecipe: false, recipes: [] })).toEqual({ kind: "not_a_recipe" })
    expect(mapAiOutputToDraft({ isRecipe: true, recipes: [] })).toEqual({ kind: "not_a_recipe" })
  })

  it("handles quantity ranges like '2-3' and unicode fractions like '½'", () => {
    const result = mapAiOutputToDraft({
      isRecipe: true,
      recipes: [
        {
          title: "Tea",
          description: "",
          yieldCount: null,
          yieldNoun: null,
          totalTimeMinutes: null,
          ingredients: [
            {
              section: null,
              name: "cardamom pods",
              quantity: "2-3",
              unit: null,
              note: "",
              optional: false,
            },
            {
              section: null,
              name: "milk",
              quantity: "½",
              unit: "cup",
              note: "",
              optional: false,
            },
          ],
          steps: [{ text: "Boil together.", ingredientIndices: [0, 1] }],
          tips: [],
          suggestedTags: [],
        },
      ],
    })

    expect(result.kind).toBe("recipe")
    if (result.kind !== "recipe") return
    expect(result.content.ingredients[0]!.quantity).toEqual({ amount: 2, upTo: 3 })
    expect(result.content.ingredients[1]!.quantity).toEqual({ amount: 0.5, upTo: null })
    expect(result.content.totalTime).toBeNull()
    expect(result.content.yield).toBeNull()
  })
})
