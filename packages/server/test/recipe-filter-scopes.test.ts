import { describe, expect, it } from "vitest"

import type { FilteredRecipesResponse } from "@recipe-dock/domain"

import { createGroup, joined } from "./groups.ts"
import { setup } from "./harness.ts"
import { createDraft, publish, publishableRecipe } from "./recipes.ts"

describe("GET /api/recipes?scope=... (scoped structured filters)", () => {
  it("filters favorites, public feed, group, and member scopes with access checks", async () => {
    const api = setup()
    const alice = await api.signUpWithGoogle({ name: "Alice" })
    const bob = await api.signUpWithGoogle({ name: "Bob" })
    const carol = await api.signUpWithGoogle({ name: "Carol" })

    const group = await createGroup(api, bob, "Family")
    await joined(api, alice, group.inviteToken)

    const publicFast = await createDraft(
      api,
      bob,
      publishableRecipe({
        title: "Quick Italian Pasta",
        totalTime: 15,
        cuisines: ["Italian"],
        mealTypes: ["Dinner"],
        foodCategories: ["Pasta"],
        tags: ["quick"],
      }),
    )
    expect((await publish(api, bob, publicFast, "public")).status).toBe(200)

    const publicSlow = await createDraft(
      api,
      bob,
      publishableRecipe({
        title: "Slow Pakistani Biryani",
        totalTime: 120,
        cuisines: ["Pakistani"],
        mealTypes: ["Dinner"],
        foodCategories: ["Rice Dishes"],
        tags: ["festive"],
      }),
    )
    expect((await publish(api, bob, publicSlow, "public")).status).toBe(200)

    const groupOnly = await createDraft(
      api,
      bob,
      publishableRecipe({
        title: "Family Turkish Soup",
        totalTime: 30,
        cuisines: ["Turkish"],
        mealTypes: ["Lunch"],
        foodCategories: ["Soups"],
        tags: ["family"],
      }),
    )
    expect((await publish(api, bob, groupOnly, "group", [group.id])).status).toBe(200)

    const bobPrivate = await createDraft(
      api,
      bob,
      publishableRecipe({
        title: "Bob Private Tacos",
        totalTime: 15,
        cuisines: ["Mexican"],
      }),
    )
    expect((await publish(api, bob, bobPrivate, "private")).status).toBe(200)

    // Alice favorites two recipes (one public, one group-shared)
    expect(
      (await api.call(`/api/recipes/${publicFast.id}/favorite`, { as: alice, method: "PUT" }))
        .status,
    ).toBe(200)
    expect(
      (await api.call(`/api/recipes/${groupOnly.id}/favorite`, { as: alice, method: "PUT" }))
        .status,
    ).toBe(200)

    // Public Feed scope: only public recipes, supports cuisine + time filters
    const publicRes = await api.call("/api/recipes?scope=public&cuisine=italian", { as: alice })
    expect(publicRes.status).toBe(200)
    const publicBody = await publicRes.json<FilteredRecipesResponse>()
    expect(publicBody.items.map((r) => r.title)).toEqual(["Quick Italian Pasta"])
    expect(publicBody.items[0]?.authorName).toBe("Bob")
    expect(publicBody.availableOptions.cuisine).toContain("Pakistani")
    expect(publicBody.availableOptions.cuisine).not.toContain("Turkish")

    // Favorites scope: only Alice's favorites, supports facet filters
    const favAll = await api
      .call("/api/recipes?scope=favorites", { as: alice })
      .then((r) => r.json<FilteredRecipesResponse>())
    expect(favAll.total).toBe(2)
    expect(favAll.availableOptions.cuisine).toEqual(["Italian", "Turkish"])

    const favFiltered = await api
      .call("/api/recipes?scope=favorites&cuisine=turkish", { as: alice })
      .then((r) => r.json<FilteredRecipesResponse>())
    expect(favFiltered.items.map((r) => r.title)).toEqual(["Family Turkish Soup"])

    // Group scope: only recipes shared to that group; non-member gets 404
    const groupRes = await api.call(`/api/recipes?scope=group&groupId=${group.id}`, { as: alice })
    expect(groupRes.status).toBe(200)
    const groupBody = await groupRes.json<FilteredRecipesResponse>()
    expect(groupBody.items.map((r) => r.title)).toEqual(["Family Turkish Soup"])

    const nonMemberGroupRes = await api.call(`/api/recipes?scope=group&groupId=${group.id}`, {
      as: carol,
    })
    expect(nonMemberGroupRes.status).toBe(404)

    // Member scope: Alice sees Bob's public + shared group recipes, never Bob's private recipe
    const memberRes = await api.call(`/api/recipes?scope=member&memberId=${bob}&maxTime=30`, {
      as: alice,
    })
    expect(memberRes.status).toBe(200)
    const memberBody = await memberRes.json<FilteredRecipesResponse>()
    expect(memberBody.items.map((r) => r.title).toSorted()).toEqual([
      "Family Turkish Soup",
      "Quick Italian Pasta",
    ])
    expect(memberBody.availableOptions.cuisine).not.toContain("Mexican")

    // Unknown member returns 404
    const missingMemberRes = await api.call("/api/recipes?scope=member&memberId=does-not-exist", {
      as: alice,
    })
    expect(missingMemberRes.status).toBe(404)
  })
})
