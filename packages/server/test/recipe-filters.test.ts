import { describe, expect, it } from "vitest"

import type { FilteredRecipesResponse } from "@recipe-dock/domain"

import { createGroup, joined } from "./groups.ts"
import { setup } from "./harness.ts"
import { createDraft, json, newRecipe, publish, publishableRecipe } from "./recipes.ts"

describe("GET /api/recipes (structured filters)", () => {
  it("requires authentication", async () => {
    const api = setup()
    const res = await api.call("/api/recipes")
    expect(res.status).toBe(401)
  })

  it("scopes results to authored and group-shared recipes only", async () => {
    const api = setup()
    const alice = await api.signUpWithGoogle({ name: "Alice" })
    const bob = await api.signUpWithGoogle({ name: "Bob" })
    const group = await createGroup(api, bob, "Family")
    await joined(api, alice, group.inviteToken)

    await createDraft(
      api,
      alice,
      newRecipe({
        title: "Karachi Chicken Biryani",
        prepMinutes: 25,
        cookMinutes: 50,
        mealTypes: ["Lunch", "Dinner"],
        cuisines: ["Pakistani"],
        foodCategories: ["Rice Dishes", "Main Course"],
        tags: ["spicy", "weekend"],
      }),
    )

    const menemen = await createDraft(
      api,
      bob,
      publishableRecipe({
        title: "Turkish Menemen",
        prepMinutes: 10,
        cookMinutes: null,
        mealTypes: ["Breakfast"],
        cuisines: ["Turkish"],
        foodCategories: ["Main Course"],
        tags: ["one pan"],
      }),
    )
    const menemenPub = await publish(api, bob, menemen, "group", [group.id])
    expect(menemenPub.status).toBe(200)

    const tacos = await createDraft(
      api,
      bob,
      publishableRecipe({
        title: "Secret Mexican Tacos",
        prepMinutes: 10,
        cookMinutes: 10,
        mealTypes: ["Dinner"],
        cuisines: ["Mexican"],
        foodCategories: ["Snacks & Fast Food"],
        tags: ["secret"],
      }),
    )
    const tacosPub = await publish(api, bob, tacos, "private")
    expect(tacosPub.status).toBe(200)

    const res = await api.call("/api/recipes", { as: alice })
    expect(res.status).toBe(200)
    const body = await res.json<FilteredRecipesResponse>()

    expect(body.totalAccessible).toBe(2)
    expect(body.total).toBe(2)
    const titles = new Set(body.items.map((r) => r.title))
    expect(titles.has("Karachi Chicken Biryani")).toBe(true)
    expect(titles.has("Turkish Menemen")).toBe(true)
    expect(titles.has("Secret Mexican Tacos")).toBe(false)

    const shared = body.items.find((r) => r.title === "Turkish Menemen")
    expect(shared?.sharedBy).toBe("Bob")
    expect(body.availableOptions.cuisine).not.toContain("Mexican")
    expect(body.accessibleTags).not.toContain("secret")
  })

  it("supports OR within group, AND across groups, AND with search, time fallbacks, and pagination", async () => {
    const api = setup()
    const alice = await api.signUpWithGoogle({ name: "Alice" })

    await createDraft(
      api,
      alice,
      newRecipe({
        title: "Karachi Chicken Biryani",
        prepMinutes: 25,
        cookMinutes: 50,
        mealTypes: ["Lunch", "Dinner"],
        cuisines: ["Pakistani"],
        foodCategories: ["Rice Dishes", "Main Course"],
        tags: ["spicy", "weekend"],
      }),
    )
    await createDraft(
      api,
      alice,
      newRecipe({
        title: "Quick Chicken Karahi",
        prepMinutes: 10,
        cookMinutes: 18,
        mealTypes: ["Dinner"],
        cuisines: ["Pakistani"],
        foodCategories: ["Main Course"],
        tags: ["spicy", "weeknight"],
      }),
    )
    await createDraft(
      api,
      alice,
      newRecipe({
        title: "15-Minute Cacio e Pepe",
        prepMinutes: null,
        cookMinutes: 15,
        mealTypes: ["Lunch", "Dinner"],
        cuisines: ["Italian"],
        foodCategories: ["Pasta"],
        tags: ["weeknight"],
      }),
    )
    await createDraft(
      api,
      alice,
      newRecipe({
        title: "No-Time Heirloom Bread",
        prepMinutes: null,
        cookMinutes: null,
        totalTime: null,
        mealTypes: ["Breakfast"],
        cuisines: ["British"],
        foodCategories: ["Breads & Parathas"],
        tags: ["heirloom"],
      }),
    )
    await createDraft(
      api,
      alice,
      newRecipe({
        title: "Preset 15m Eggs",
        totalTime: 15,
        mealTypes: ["Breakfast"],
        cuisines: ["Turkish"],
      }),
    )

    // OR within cuisine: Pakistani OR Italian
    const orRes = await api.call("/api/recipes?cuisine=pakistani&cuisine=italian", { as: alice })
    const orBody = await orRes.json<FilteredRecipesResponse>()
    expect(orBody.total).toBe(3)

    // AND across cuisine + mealType + maxTime
    const andRes = await api.call("/api/recipes?cuisine=pakistani&mealType=dinner&maxTime=30", {
      as: alice,
    })
    const andBody = await andRes.json<FilteredRecipesResponse>()
    expect(andBody.items.map((r) => r.title)).toEqual(["Quick Chicken Karahi"])

    // AND with search query
    const searchRes = await api.call("/api/recipes?cuisine=pakistani&q=biryani", { as: alice })
    const searchBody = await searchRes.json<FilteredRecipesResponse>()
    expect(searchBody.items.map((r) => r.title)).toEqual(["Karachi Chicken Biryani"])

    // Single-select Time Filter: <= 15 min matches cook=15 and totalTime=15, excludes null
    const under15Res = await api.call("/api/recipes?maxTime=15", { as: alice })
    const under15 = await under15Res.json<FilteredRecipesResponse>()
    expect(under15.items.map((r) => r.title).toSorted()).toEqual([
      "15-Minute Cacio e Pepe",
      "Preset 15m Eggs",
    ])

    // > 1 hr matches Biryani (75 min) only
    const over60Res = await api.call("/api/recipes?maxTime=gt60", { as: alice })
    const over60 = await over60Res.json<FilteredRecipesResponse>()
    expect(over60.items.map((r) => r.title)).toEqual(["Karachi Chicken Biryani"])

    // Pagination + hides 0-recipe options
    const pageRes = await api.call("/api/recipes?page=2&pageSize=2", { as: alice })
    const pageBody = await pageRes.json<FilteredRecipesResponse>()
    expect(pageBody.page).toBe(2)
    expect(pageBody.pageSize).toBe(2)
    expect(pageBody.total).toBe(5)
    expect(pageBody.totalPages).toBe(3)
    expect(pageBody.items).toHaveLength(2)
    expect(pageBody.availableOptions.cuisine).toContain("Pakistani")
    expect(pageBody.availableOptions.cuisine).not.toContain("Japanese")

    // Verify POST /api/recipes accepts curated facets cleanly
    const postRes = await api.call("/api/recipes", {
      as: alice,
      method: "POST",
      ...json(newRecipe({ title: "Miso Soup", cuisines: ["Japanese"], foodCategories: ["Soups"] })),
    })
    expect(postRes.status).toBe(200)
  })
})
