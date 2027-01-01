import { describe, expect, it } from "vitest"

import { countryName, countryOptions, isCountryCode } from "../src/lib/countries.ts"

describe("countries helpers", () => {
  it("validates ISO country codes", () => {
    expect(isCountryCode("PK")).toBe(true)
    expect(isCountryCode("GB")).toBe(true)
    expect(isCountryCode("IT")).toBe(true)
    expect(isCountryCode("XX")).toBe(false)
    expect(isCountryCode("pk")).toBe(false)
  })

  it("resolves English country names and provides sorted options", () => {
    expect(countryName("PK")).toBe("Pakistan")
    expect(countryName("IT")).toBe("Italy")
    expect(countryOptions.length).toBeGreaterThan(200)
    expect(
      countryOptions.some((option) => option.code === "PK" && option.name === "Pakistan"),
    ).toBe(true)
    const names = countryOptions.map((option) => option.name)
    const sorted = names.toSorted((a, b) => a.localeCompare(b, "en"))
    expect(names).toEqual(sorted)
  })
})
