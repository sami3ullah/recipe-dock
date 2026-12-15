import { describe, expect, it } from "vitest"

import { readIngredientLine } from "../src/index.ts"

describe("Reading a typed Ingredient line", () => {
  it.each([
    ["250 g chicken", { amount: 250, upTo: null }, "g", "chicken"],
    ["250g chicken breast", { amount: 250, upTo: null }, "g", "chicken breast"],
    ["1.5 cups flour", { amount: 1.5, upTo: null }, "cup", "flour"],
    ["0.25 tsp turmeric", { amount: 0.25, upTo: null }, "tsp", "turmeric"],
    ["1/2 tsp salt", { amount: 0.5, upTo: null }, "tsp", "salt"],
    ["1 1/2 tbsp butter", { amount: 1.5, upTo: null }, "tbsp", "butter"],
    ["½ cup yoghurt", { amount: 0.5, upTo: null }, "cup", "yoghurt"],
    ["1½ kg mutton", { amount: 1.5, upTo: null }, "kg", "mutton"],
    ["2-3 cloves garlic", { amount: 2, upTo: 3 }, "clove", "garlic"],
    ["2 to 3 green chillies", { amount: 2, upTo: 3 }, null, "green chillies"],
    ["3 eggs", { amount: 3, upTo: null }, null, "eggs"],
    ["2 tablespoons oil", { amount: 2, upTo: null }, "tbsp", "oil"],
    ["1 teaspoon cumin seeds", { amount: 1, upTo: null }, "tsp", "cumin seeds"],
    ["500 grams lamb", { amount: 500, upTo: null }, "g", "lamb"],
    ["1 litre milk", { amount: 1, upTo: null }, "l", "milk"],
    ["200 ml cream", { amount: 200, upTo: null }, "ml", "cream"],
    ["8 fl oz stock", { amount: 8, upTo: null }, "fl oz", "stock"],
    ["2 lbs potatoes", { amount: 2, upTo: null }, "lb", "potatoes"],
    ["1 pinch saffron", { amount: 1, upTo: null }, "pinch", "saffron"],
    ["1 bunch coriander", { amount: 1, upTo: null }, "bunch", "coriander"],
    ["1 can chickpeas", { amount: 1, upTo: null }, "can", "chickpeas"],
  ])("%s", (line, quantity, unit, name) => {
    expect(readIngredientLine(line)).toEqual({ quantity, unit, name, note: "" })
  })

  it("leaves the quantity empty for 'salt to taste'", () => {
    expect(readIngredientLine("salt to taste")).toEqual({
      quantity: null,
      unit: null,
      name: "salt to taste",
      note: "",
    })
  })

  it("reads what follows a comma as the note", () => {
    expect(readIngredientLine("2 cloves garlic, crushed")).toEqual({
      quantity: { amount: 2, upTo: null },
      unit: "clove",
      name: "garlic",
      note: "crushed",
    })
  })

  it("doesn't take a word that only starts like a unit", () => {
    expect(readIngredientLine("2 large onions")).toEqual({
      quantity: { amount: 2, upTo: null },
      unit: null,
      name: "large onions",
      note: "",
    })
  })

  it("reads only an amount while the name is still being typed", () => {
    expect(readIngredientLine("250 g")).toEqual({
      quantity: { amount: 250, upTo: null },
      unit: "g",
      name: "",
      note: "",
    })
  })

  it.each([[""], ["   "], ["For the sauce:"]])("skips %j", (line) => {
    expect(readIngredientLine(line)).toBeNull()
  })
})
