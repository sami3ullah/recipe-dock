import { describe, expect, it } from "vitest"

import { buildZip, readZipEntries } from "../src/zip.ts"

describe("ZIP builder", () => {
  it("packs UTF-8 text and binary entries into a valid ZIP archive", () => {
    const photo = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
    const zip = buildZip([
      { name: "profile.json", data: '{"displayName":"Aisha"}' },
      { name: "recipes/nani-biryani.json", data: '{"title":"Nani’s Biryani"}' },
      { name: "cover-photos/r1/p1.jpg", data: photo },
    ])

    // Standard ZIP local file header signature (PK\x03\x04)
    expect(zip[0]).toBe(0x50)
    expect(zip[1]).toBe(0x4b)
    expect(zip[2]).toBe(0x03)
    expect(zip[3]).toBe(0x04)

    const entries = readZipEntries(zip)
    expect([...entries.keys()]).toEqual([
      "profile.json",
      "recipes/nani-biryani.json",
      "cover-photos/r1/p1.jpg",
    ])
    expect(new TextDecoder().decode(entries.get("profile.json"))).toBe('{"displayName":"Aisha"}')
    expect(new TextDecoder().decode(entries.get("recipes/nani-biryani.json"))).toBe(
      '{"title":"Nani’s Biryani"}',
    )
    expect(entries.get("cover-photos/r1/p1.jpg")).toEqual(photo)
  })

  it("handles an empty archive", () => {
    const zip = buildZip([])
    const entries = readZipEntries(zip)
    expect(entries.size).toBe(0)
  })
})
