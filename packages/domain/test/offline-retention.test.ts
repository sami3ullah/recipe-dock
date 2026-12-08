import { describe, expect, it } from "vitest"

import {
  OFFLINE_RECENT_RECIPE_LIMIT,
  type OfflineRecipeEntry,
  recordOpenedRecipe,
  removeOfflineRecipe,
  retainedOfflineRecipeIds,
} from "../src/index.ts"

describe("offline recipe retention", () => {
  it("keeps up to 20 most recently opened Recipes and drops the oldest first", () => {
    let entries: ReadonlyArray<OfflineRecipeEntry> = []
    for (let i = 1; i <= 25; i += 1) {
      entries = recordOpenedRecipe(entries, {
        recipeId: `r-${i}`,
        openedAt: i * 1000,
        linkedRecipeIds: [],
      })
    }
    expect(entries).toHaveLength(OFFLINE_RECENT_RECIPE_LIMIT)
    expect(entries[0]?.recipeId).toBe("r-25")
    expect(entries.at(-1)?.recipeId).toBe("r-6")

    const retained = retainedOfflineRecipeIds(entries)
    expect(retained.has("r-25")).toBe(true)
    expect(retained.has("r-6")).toBe(true)
    expect(retained.has("r-5")).toBe(false)
    expect(retained.has("r-1")).toBe(false)
  })

  it("moves a re-opened Recipe to the front instead of duplicating it", () => {
    let entries: ReadonlyArray<OfflineRecipeEntry> = []
    for (let i = 1; i <= 20; i += 1) {
      entries = recordOpenedRecipe(entries, {
        recipeId: `r-${i}`,
        openedAt: i * 1000,
        linkedRecipeIds: [],
      })
    }
    // Re-open the oldest one (r-1), then open a brand new one (r-21).
    entries = recordOpenedRecipe(entries, {
      recipeId: "r-1",
      openedAt: 30_000,
      linkedRecipeIds: ["linked-a"],
    })
    entries = recordOpenedRecipe(entries, {
      recipeId: "r-21",
      openedAt: 31_000,
      linkedRecipeIds: [],
    })

    expect(entries).toHaveLength(20)
    const retained = retainedOfflineRecipeIds(entries)
    expect(retained.has("r-1")).toBe(true)
    expect(retained.has("linked-a")).toBe(true)
    expect(retained.has("r-21")).toBe(true)
    // r-2 is now the oldest and gets dropped
    expect(retained.has("r-2")).toBe(false)
  })

  it("keeps direct Linked Recipes without counting them toward the 20-Recipe limit", () => {
    let entries: ReadonlyArray<OfflineRecipeEntry> = []
    for (let i = 1; i <= 20; i += 1) {
      entries = recordOpenedRecipe(entries, {
        recipeId: `r-${i}`,
        openedAt: i * 1000,
        linkedRecipeIds: [`link-${i}-a`, `link-${i}-b`],
      })
    }
    const retained = retainedOfflineRecipeIds(entries)
    // 20 primary + 40 direct linked = 60 total
    expect(retained.size).toBe(60)
    expect(retained.has("link-1-a")).toBe(true)
    expect(retained.has("link-20-b")).toBe(true)
  })

  it("drops a Linked Recipe when its parent Recipe is evicted (unless another kept Recipe links it)", () => {
    let entries: ReadonlyArray<OfflineRecipeEntry> = [
      { recipeId: "r-1", openedAt: 1000, linkedRecipeIds: ["only-in-r1", "shared-link"] },
      { recipeId: "r-2", openedAt: 2000, linkedRecipeIds: ["shared-link"] },
    ]
    entries = recordOpenedRecipe(
      entries,
      { recipeId: "r-3", openedAt: 3000, linkedRecipeIds: [] },
      2,
    )
    const retained = retainedOfflineRecipeIds(entries)
    expect(retained.has("r-1")).toBe(false)
    expect(retained.has("only-in-r1")).toBe(false)
    expect(retained.has("shared-link")).toBe(true)
  })

  it("removes a Recipe immediately when gone or no longer visible, including from linkedRecipeIds", () => {
    const entries: ReadonlyArray<OfflineRecipeEntry> = [
      { recipeId: "r-1", openedAt: 1000, linkedRecipeIds: ["r-2", "r-3"] },
      { recipeId: "r-2", openedAt: 2000, linkedRecipeIds: [] },
    ]
    const next = removeOfflineRecipe(entries, "r-2")
    const retained = retainedOfflineRecipeIds(next)
    expect(retained.has("r-2")).toBe(false)
    expect(retained.has("r-1")).toBe(true)
    expect(retained.has("r-3")).toBe(true)
  })
})
