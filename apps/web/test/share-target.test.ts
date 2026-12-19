import { describe, expect, it } from "vitest"

import { joinSharedText, parseString } from "../src/lib/share-target.ts"

describe("parseString", () => {
  it("returns non-empty strings unchanged", () => {
    expect(parseString("Nani's Karahi")).toBe("Nani's Karahi")
    expect(parseString("  padded  ")).toBe("  padded  ")
  })

  it("returns undefined for blank strings and non-strings", () => {
    expect(parseString("")).toBeUndefined()
    expect(parseString("   \n\t ")).toBeUndefined()
    expect(parseString(null)).toBeUndefined()
    expect(parseString(undefined)).toBeUndefined()
    expect(parseString(42)).toBeUndefined()
    expect(parseString({})).toBeUndefined()
  })
})

describe("joinSharedText", () => {
  it("joins title, text, and url with blank lines", () => {
    expect(
      joinSharedText({
        title: "Cacio e Pepe",
        text: "200g pasta, 80g pecorino",
        url: "https://example.com/cacio-e-pepe",
      }),
    ).toBe("Cacio e Pepe\n\n200g pasta, 80g pecorino\n\nhttps://example.com/cacio-e-pepe")
  })

  it("omits missing or whitespace-only parts", () => {
    expect(joinSharedText({ title: "  ", text: "Just the text", url: undefined })).toBe(
      "Just the text",
    )
    expect(joinSharedText({ title: "Title", url: "https://example.com" })).toBe(
      "Title\n\nhttps://example.com",
    )
    expect(joinSharedText({})).toBe("")
  })
})
