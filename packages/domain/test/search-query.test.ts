import { describe, expect, it } from "vitest"

import {
  ftsMatchExpression,
  ftsTitleMatchExpression,
  matchesTotalTimeRange,
  searchTerms,
  totalTimeChips,
  wordPrefixMatches,
} from "../src/index.ts"

describe("totalTimeChips and matchesTotalTimeRange", () => {
  it("exposes the five chips in spec order", () => {
    expect(totalTimeChips.map((chip) => ({ id: chip.id, label: chip.label }))).toEqual([
      { id: "15m", label: "15 min" },
      { id: "30m", label: "30 min" },
      { id: "1h", label: "1 h" },
      { id: "1-2h", label: "1-2 h" },
      { id: "2h+", label: "2 h+" },
    ])
  })

  it("matches every preset against each chip range", () => {
    const presets = [15, 30, 45, 60, 120, 180]
    expect(presets.filter((m) => matchesTotalTimeRange(m, "15m"))).toEqual([15])
    expect(presets.filter((m) => matchesTotalTimeRange(m, "30m"))).toEqual([15, 30])
    expect(presets.filter((m) => matchesTotalTimeRange(m, "1h"))).toEqual([15, 30, 45, 60])
    expect(presets.filter((m) => matchesTotalTimeRange(m, "1-2h"))).toEqual([120])
    expect(presets.filter((m) => matchesTotalTimeRange(m, "2h+"))).toEqual([180])
  })

  it("never matches null totalTime when a range is active, and matches everything when null", () => {
    expect(matchesTotalTimeRange(null, "15m")).toBe(false)
    expect(matchesTotalTimeRange(null, "2h+")).toBe(false)
    expect(matchesTotalTimeRange(null, null)).toBe(true)
    expect(matchesTotalTimeRange(45, null)).toBe(true)
  })
})

describe("searchTerms and FTS5 expressions", () => {
  it("extracts lowercased word tokens and strips punctuation and FTS operators", () => {
    expect(searchTerms("  Chick Karahi! ")).toEqual(["chick", "karahi"])
    expect(searchTerms('chicken "OR" NOT * (daal):')).toEqual(["chicken", "or", "not", "daal"])
    expect(searchTerms("   ---   ")).toEqual([])
  })

  it("builds safe FTS5 prefix expressions requiring every typed word", () => {
    expect(ftsMatchExpression("chick")).toBe('"chick"*')
    expect(ftsMatchExpression("chick kar")).toBe('"chick"* "kar"*')
    expect(ftsMatchExpression("   ")).toBeNull()
  })

  it("builds title-scoped FTS5 prefix expressions", () => {
    expect(ftsTitleMatchExpression("chick")).toBe('title : "chick"*')
    expect(ftsTitleMatchExpression("chick kar")).toBe('title : "chick"* title : "kar"*')
    expect(ftsTitleMatchExpression("")).toBeNull()
  })

  it("checks whether every typed term matches the start of a word in text", () => {
    expect(wordPrefixMatches("Chicken Karahi", ["chick"])).toBe(true)
    expect(wordPrefixMatches("Chicken Karahi", ["chick", "kar"])).toBe(true)
    expect(wordPrefixMatches("Chicken Karahi", ["hick"])).toBe(false)
    expect(wordPrefixMatches("Aisha Khan", ["khan", "ai"])).toBe(true)
    expect(wordPrefixMatches("Aisha Khan", [])).toBe(false)
  })
})
