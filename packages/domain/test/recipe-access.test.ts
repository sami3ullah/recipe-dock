import { describe, expect, it } from "vitest"

import { recipeAccess, visibilityNarrowing } from "../src/recipe-access.ts"

const base = {
  ownerId: "aisha",
  state: "published" as const,
  visibility: "public" as const,
  groupIds: [] as ReadonlyArray<string>,
  deletedAt: null as number | null,
}

describe("recipeAccess for logged-out visitors", () => {
  it("returns teaser for a Published Public Recipe", () => {
    expect(recipeAccess(null, base)).toBe("teaser")
  })

  it.each([
    ["Draft", { ...base, state: "draft" as const }],
    ["Private", { ...base, visibility: "private" as const }],
    ["Group", { ...base, visibility: "group" as const, groupIds: ["g1"] }],
    ["Deleted Public", { ...base, deletedAt: 1000 }],
  ])("returns notAvailable for %s", (_label, recipe) => {
    expect(recipeAccess(null, recipe)).toBe("notAvailable")
  })
})

describe("visibilityNarrowing", () => {
  it("returns null when publishing a Draft (never narrowing)", () => {
    expect(
      visibilityNarrowing(
        { state: "draft", visibility: "public", groupIds: [] },
        { visibility: "private", groupIds: [] },
      ),
    ).toBeNull()
  })

  it.each([
    [
      "Private to Group",
      { state: "published" as const, visibility: "private" as const, groupIds: [] },
      { visibility: "group" as const, groupIds: ["g1"] },
    ],
    [
      "Private to Public",
      { state: "published" as const, visibility: "private" as const, groupIds: [] },
      { visibility: "public" as const, groupIds: [] },
    ],
    [
      "Group to Public",
      { state: "published" as const, visibility: "group" as const, groupIds: ["g1"] },
      { visibility: "public" as const, groupIds: [] },
    ],
    [
      "adding a Group",
      { state: "published" as const, visibility: "group" as const, groupIds: ["g1"] },
      { visibility: "group" as const, groupIds: ["g1", "g2"] },
    ],
    [
      "unchanged Group",
      { state: "published" as const, visibility: "group" as const, groupIds: ["g1"] },
      { visibility: "group" as const, groupIds: ["g1"] },
    ],
    [
      "Public dropping a Group (still Public)",
      { state: "published" as const, visibility: "public" as const, groupIds: ["g1"] },
      { visibility: "public" as const, groupIds: [] },
    ],
  ])("returns null when widening or unchanged: %s", (_label, from, to) => {
    expect(visibilityNarrowing(from, to)).toBeNull()
  })

  it("detects Public to Private", () => {
    expect(
      visibilityNarrowing(
        { state: "published", visibility: "public", groupIds: [] },
        { visibility: "private", groupIds: [] },
      ),
    ).toEqual({ kind: "publicToPrivate" })
  })

  it("detects Public to Group", () => {
    expect(
      visibilityNarrowing(
        { state: "published", visibility: "public", groupIds: ["g1"] },
        { visibility: "group", groupIds: ["g1"] },
      ),
    ).toEqual({ kind: "publicToGroup" })
  })

  it("detects Group to Private", () => {
    expect(
      visibilityNarrowing(
        { state: "published", visibility: "group", groupIds: ["g1", "g2"] },
        { visibility: "private", groupIds: [] },
      ),
    ).toEqual({ kind: "groupToPrivate", removedGroupIds: ["g1", "g2"] })
  })

  it("detects removing one or more Groups from a Group Recipe", () => {
    expect(
      visibilityNarrowing(
        { state: "published", visibility: "group", groupIds: ["g1", "g2"] },
        { visibility: "group", groupIds: ["g2", "g3"] },
      ),
    ).toEqual({ kind: "removedGroups", removedGroupIds: ["g1"] })
  })
})
