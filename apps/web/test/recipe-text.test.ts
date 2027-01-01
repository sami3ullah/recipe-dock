import { describe, expect, it } from "vitest"

import {
  amountText,
  dateText,
  ingredientText,
  isUnit,
  scaledForLine,
  timeText,
  updatedText,
  yieldText,
} from "../src/lib/recipe-text.ts"

describe("isUnit", () => {
  it("accepts domain units and rejects unknown strings", () => {
    expect(isUnit("g")).toBe(true)
    expect(isUnit("tbsp")).toBe(true)
    expect(isUnit("cup")).toBe(true)
    expect(isUnit("bucket")).toBe(false)
    expect(isUnit("")).toBe(false)
  })
})

describe("amountText", () => {
  it("formats single amounts, ranges, and null", () => {
    expect(amountText(null)).toBe("")
    expect(amountText({ amount: 250, upTo: null })).toBe("250")
    expect(amountText({ amount: 0.5, upTo: null })).toBe("0.5")
    expect(amountText({ amount: 2, upTo: 3 })).toBe("2-3")
    expect(amountText({ amount: 1.3333333, upTo: null })).toBe("1.333")
  })
})

describe("ingredientText", () => {
  it("formats quantity, unit, and name with optional scaling", () => {
    expect(
      ingredientText({ quantity: { amount: 250, upTo: null }, unit: "g", name: "chicken" }),
    ).toBe("250 g chicken")
    expect(ingredientText({ quantity: null, unit: null, name: "salt to taste" })).toBe(
      "salt to taste",
    )
    expect(
      ingredientText(
        { quantity: { amount: 200, upTo: null }, unit: "g", name: "flour" },
        { base: 2, scaled: 4 },
      ),
    ).toBe("400 g flour")
  })
})

describe("yieldText and scaledForLine", () => {
  it("singularises known nouns when count is 1", () => {
    expect(yieldText(null)).toBe("")
    expect(yieldText({ count: 1, noun: "servings" })).toBe("1 serving")
    expect(yieldText({ count: 4, noun: "servings" })).toBe("4 servings")
    expect(yieldText({ count: 1, noun: "loaves" })).toBe("1 loaf")
    expect(yieldText({ count: 1, noun: "sandwiches" })).toBe("1 sandwich")
    expect(yieldText({ count: 1, noun: "bowls" })).toBe("1 bowls")
  })

  it("builds the scaled-for summary line", () => {
    expect(scaledForLine({ count: 4, noun: "sandwiches" }, 6)).toBe(
      "For 6 sandwiches · Recipe makes 4",
    )
    expect(scaledForLine({ count: 4, noun: "servings" }, 1)).toBe("For 1 serving · Recipe makes 4")
  })
})

describe("timeText, dateText, and updatedText", () => {
  it("formats time and dates", () => {
    expect(timeText(null)).toBe("")
    expect(timeText(45)).toBe("45 min")
    expect(timeText(120)).toBe("1 to 2 hours")
    expect(timeText(90)).toBe("90 min")
    expect(dateText(Date.UTC(2027, 0, 3, 12, 0, 0))).toBe("3 Jan 2027")
  })

  it("shows Updated only for published recipes edited after first publish", () => {
    const first = Date.UTC(2027, 0, 1, 12, 0, 0)
    const later = Date.UTC(2027, 0, 3, 12, 0, 0)
    expect(updatedText({ state: "draft", firstPublishedAt: null, updatedAt: later })).toBeNull()
    expect(
      updatedText({ state: "published", firstPublishedAt: first, updatedAt: first }),
    ).toBeNull()
    expect(updatedText({ state: "published", firstPublishedAt: first, updatedAt: later })).toBe(
      "Updated 3 Jan 2027",
    )
  })
})
