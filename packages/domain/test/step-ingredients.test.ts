import { describe, expect, it } from "vitest"

import { matchStepIngredients, mentionsAmount, splitStepText } from "../src/index.ts"

const pantry = [
  { id: "chicken", name: "Chicken breast" },
  { id: "onion", name: "Red onions" },
  { id: "tomato", name: "tomato" },
  { id: "garlic", name: "garlic" },
  { id: "garlic-paste", name: "garlic paste" },
  { id: "chilli", name: "green chillies" },
  { id: "salt", name: "salt" },
  { id: "oil", name: "oil" },
  { id: "coriander", name: "Fresh coriander" },
  { id: "unnamed", name: "  " },
]

describe("Pre-filling a Step's Ingredients from its words", () => {
  it.each([
    ["Brown the chicken breast in hot oil.", ["chicken", "oil"]],
    ["Fry the onions until golden.", ["onion"]],
    ["Add the tomatoes and salt.", ["tomato", "salt"]],
    ["Stir in the garlic paste.", ["garlic-paste"]],
    ["Add the garlic, then the garlic paste.", ["garlic", "garlic-paste"]],
    ["Slit the green chilli and add it.", ["chilli"]],
    ["Scatter over the coriander.", ["coriander"]],
    ["SALT generously.", ["salt"]],
    ["Boil the water.", []],
    ["Toil away.", []],
    ["Saltiness matters.", []],
  ])("%s", (text, ids) => {
    expect(matchStepIngredients(text, pantry)).toEqual(ids)
  })

  it("lists each Ingredient once, in the order the Recipe lists them", () => {
    expect(matchStepIngredients("Salt the oil, then salt the chicken breast.", pantry)).toEqual([
      "chicken",
      "salt",
      "oil",
    ])
  })

  it("finds the chicken in 'the chicken' when the Ingredient is 'Chicken breast'", () => {
    expect(matchStepIngredients("Marinate the chicken overnight.", pantry)).toEqual(["chicken"])
  })
})

describe("Nudging owners to link amounts rather than write them", () => {
  it.each([
    ["Add 2 tbsp oil.", true],
    ["Add 250g chicken.", true],
    ["Stir in 1/2 cup yoghurt.", true],
    ["Add 1½ tsp salt.", true],
    ["Simmer for 20 minutes.", false],
    ["Bake at 180°C for 1 hour.", false],
    ["Add the oil.", false],
    ["Cut into 2 pieces of about 5 cm.", true],
  ])("%s", (text, nudge) => {
    expect(mentionsAmount(text)).toBe(nudge)
  })
})

describe("Splitting a long Step in two", () => {
  it("splits at the sentence break nearest the middle", () => {
    expect(
      splitStepText("Heat the oil. Add the onions and fry them gently. Add the garlic. Stir well."),
    ).toEqual(["Heat the oil. Add the onions and fry them gently.", "Add the garlic. Stir well."])
  })

  it("falls back to a comma, then to the space nearest the middle", () => {
    expect(splitStepText("Heat the oil until shimmering, then add the onions")).toEqual([
      "Heat the oil until shimmering,",
      "then add the onions",
    ])
    expect(splitStepText("Heat the oil until shimmering then add onions")).toEqual([
      "Heat the oil until",
      "shimmering then add onions",
    ])
  })

  it("can't split a single word", () => {
    expect(splitStepText("Stir.")).toBeNull()
  })
})
