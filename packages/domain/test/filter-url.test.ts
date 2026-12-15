import { describe, expect, it } from "vitest"

import {
  EMPTY_FILTERS,
  getTotalTime,
  matchesTimeThreshold,
  parseFiltersFromSearchParams,
  serializeFiltersToSearchParams,
  toggleFilter,
  type FilterState,
} from "../src/index.ts"

describe("URL filter codec", () => {
  it("parses empty search params into EMPTY_FILTERS", () => {
    expect(parseFiltersFromSearchParams("")).toEqual(EMPTY_FILTERS)
  })

  it("serializes and parses canonical slugged query parameters", () => {
    const state: FilterState = {
      search: "biryani",
      time: "30",
      mealType: ["Dinner", "Evening Snacks"],
      cuisine: ["Pakistani", "Middle Eastern"],
      foodCategory: ["Rice Dishes", "Snacks & Fast Food"],
      tag: ["Family Favorite", "Spicy"],
    }

    const params = serializeFiltersToSearchParams(state)
    expect(params.get("q")).toBe("biryani")
    expect(params.get("maxTime")).toBe("30")
    expect(params.getAll("cuisine")).toEqual(["pakistani", "middle-eastern"])
    expect(params.getAll("mealType")).toEqual(["dinner", "evening-snacks"])
    expect(params.getAll("foodCategory")).toEqual(["rice-dishes", "snacks-fast-food"])
    expect(params.getAll("tag")).toEqual(["Family Favorite", "Spicy"])

    expect(parseFiltersFromSearchParams(params)).toEqual(state)
  })

  it("accepts canonical display names, comma-separated values, and deduplicates", () => {
    const parsed = parseFiltersFromSearchParams(
      "?cuisine=Pakistani,italian&cuisine=pakistani&mealType=Dinner&maxTime=gt60&tag=Spicy&tag=Spicy",
    )

    expect(parsed).toEqual({
      search: "",
      time: "gt60",
      mealType: ["Dinner"],
      cuisine: ["Pakistani", "Italian"],
      foodCategory: [],
      tag: ["Spicy"],
    })
  })

  it("ignores invalid curated values and invalid time thresholds", () => {
    const parsed = parseFiltersFromSearchParams(
      "?cuisine=martian&cuisine=pakistani&mealType=brunch&foodCategory=unknown&maxTime=999&q=%20%20",
    )

    expect(parsed).toEqual({
      search: "",
      time: null,
      mealType: [],
      cuisine: ["Pakistani"],
      foodCategory: [],
      tag: [],
    })
  })

  it("computes total time from prep + cook with fallback to totalTime", () => {
    expect(getTotalTime({ prepMinutes: 10, cookMinutes: 20 })).toBe(30)
    expect(getTotalTime({ prepMinutes: 15, cookMinutes: null })).toBe(15)
    expect(getTotalTime({ prepMinutes: null, cookMinutes: 45 })).toBe(45)
    expect(getTotalTime({ prepMinutes: null, cookMinutes: null, totalTime: 60 })).toBe(60)
    expect(getTotalTime({ prepMinutes: null, cookMinutes: null, totalTime: null })).toBeNull()
  })

  it("matches single-select time thresholds and toggles cleanly", () => {
    expect(matchesTimeThreshold(15, "15")).toBe(true)
    expect(matchesTimeThreshold(16, "15")).toBe(false)
    expect(matchesTimeThreshold(61, "gt60")).toBe(true)
    expect(matchesTimeThreshold(60, "gt60")).toBe(false)
    expect(matchesTimeThreshold(null, "30")).toBe(false)

    const s1 = toggleFilter(EMPTY_FILTERS, "time", "15")
    expect(s1.time).toBe("15")
    const s2 = toggleFilter(s1, "time", "30")
    expect(s2.time).toBe("30")
    const s3 = toggleFilter(s2, "time", "30")
    expect(s3.time).toBeNull()
  })
})
