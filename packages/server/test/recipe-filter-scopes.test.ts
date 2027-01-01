import { env } from "cloudflare:workers"
import { describe, expect, it } from "vitest"

import type { FilteredRecipesResponse } from "@recipe-dock/domain"

import { createGroup, joined } from "./groups.ts"
import { setup } from "./harness.ts"
import { createDraft, json, publish, publishableRecipe } from "./recipes.ts"

const makeModeratorInDb = async (memberId: string) => {
  await env.DB.prepare(
    "insert into member_profile (member_id, is_moderator) values (?, 1) on conflict(member_id) do update set is_moderator = 1",
  )
    .bind(memberId)
    .run()
}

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

  it("rejects missing, empty, or whitespace groupId/memberId and invalid scope values instead of falling back to accessible", async () => {
    const api = setup()
    const alice = await api.signUpWithGoogle({ name: "Alice" })
    await createDraft(
      api,
      alice,
      publishableRecipe({
        title: "Alice Secret Draft",
        cuisines: ["Pakistani"],
        tags: ["alice-secret-tag"],
      }),
    )

    const missingParamResults = await Promise.all(
      [
        "/api/recipes?scope=group",
        "/api/recipes?scope=group&groupId=",
        "/api/recipes?scope=group&groupId=%20%20",
        "/api/recipes?scope=group&tag=alice-secret-tag",
        "/api/recipes?scope=member",
        "/api/recipes?scope=member&memberId=",
        "/api/recipes?scope=member&memberId=%20",
        "/api/recipes?scope=member&cuisine=pakistani",
      ].map(async (url) => {
        const res = await api.call(url, { as: alice })
        return { status: res.status, text: await res.text() }
      }),
    )
    for (const { status, text } of missingParamResults) {
      expect(status).toBe(404)
      expect(text).not.toContain("Alice Secret Draft")
      expect(text).not.toContain("alice-secret-tag")
      expect(text).not.toContain("availableOptions")
      expect(text).not.toContain("accessibleTags")
    }

    const invalidScopeResults = await Promise.all(
      ["/api/recipes?scope=unknown", "/api/recipes?scope=explore"].map(async (url) => {
        const res = await api.call(url, { as: alice })
        return { status: res.status, text: await res.text() }
      }),
    )
    for (const { status, text } of invalidScopeResults) {
      expect(status).toBeGreaterThanOrEqual(400)
      expect(status).toBeLessThan(500)
      expect(text).not.toContain("Alice Secret Draft")
      expect(text).not.toContain("alice-secret-tag")
    }
  })

  it("returns 404 on scope=member when the member is suspended, pending Account Deletion, or missing, and leaks neither recipes nor facets", async () => {
    const api = setup()
    const viewer = await api.signUpWithGoogle({ name: "Viewer" })
    const suspended = await api.signUpWithGoogle({ name: "Suspended" })
    const deleting = await api.signUpWithGoogle({ name: "Deleting" })
    const mod = await api.signUpWithGoogle({ name: "Moderator" })
    await makeModeratorInDb(mod)

    const pub1 = await createDraft(
      api,
      suspended,
      publishableRecipe({
        title: "Suspended Dish",
        cuisines: ["Korean"],
        tags: ["suspended-only-tag"],
      }),
    )
    expect((await publish(api, suspended, pub1, "public")).status).toBe(200)
    expect(
      (await api.call(`/api/recipes/${pub1.id}/favorite`, { as: viewer, method: "PUT" })).status,
    ).toBe(200)
    expect(
      (
        await api.call(`/api/moderation/members/${suspended}/suspend`, {
          as: mod,
          method: "POST",
          ...json({ reason: "Abuse" }),
        })
      ).status,
    ).toBe(200)

    const suspendedRes = await api.call(`/api/recipes?scope=member&memberId=${suspended}`, {
      as: viewer,
    })
    expect(suspendedRes.status).toBe(404)
    const suspendedText = await suspendedRes.text()
    expect(suspendedText).not.toContain("Suspended Dish")
    expect(suspendedText).not.toContain("suspended-only-tag")

    const pub2 = await createDraft(
      api,
      deleting,
      publishableRecipe({
        title: "Deleting Dish",
        cuisines: ["Chinese"],
        tags: ["deleting-only-tag"],
      }),
    )
    expect((await publish(api, deleting, pub2, "public")).status).toBe(200)
    expect(
      (await api.call(`/api/recipes/${pub2.id}/favorite`, { as: viewer, method: "PUT" })).status,
    ).toBe(200)
    expect(
      (
        await api.call("/api/me/delete-account", {
          as: deleting,
          method: "POST",
          ...json({ confirmation: "delete" }),
        })
      ).status,
    ).toBe(200)

    const deletingRes = await api.call(`/api/recipes?scope=member&memberId=${deleting}`, {
      as: viewer,
    })
    expect(deletingRes.status).toBe(404)
    const deletingText = await deletingRes.text()
    expect(deletingText).not.toContain("Deleting Dish")
    expect(deletingText).not.toContain("deleting-only-tag")

    // Neither suspended nor pending-deletion content or facets leak into public or favorites scopes
    const [publicHiddenRes, favoritesHiddenRes] = await Promise.all([
      api.call("/api/recipes?scope=public", { as: viewer }),
      api.call("/api/recipes?scope=favorites", { as: viewer }),
    ])
    expect(publicHiddenRes.status).toBe(200)
    expect(favoritesHiddenRes.status).toBe(200)
    const [publicHiddenBody, favoritesHiddenBody] = await Promise.all([
      publicHiddenRes.json<FilteredRecipesResponse>(),
      favoritesHiddenRes.json<FilteredRecipesResponse>(),
    ])
    expect(favoritesHiddenBody.items).toEqual([])
    for (const body of [publicHiddenBody, favoritesHiddenBody]) {
      expect(body.items.map((r) => r.title)).not.toContain("Suspended Dish")
      expect(body.items.map((r) => r.title)).not.toContain("Deleting Dish")
      expect(body.availableOptions.cuisine).not.toContain("Korean")
      expect(body.availableOptions.cuisine).not.toContain("Chinese")
      expect(body.availableOptions.tag).not.toContain("suspended-only-tag")
      expect(body.availableOptions.tag).not.toContain("deleting-only-tag")
      expect(body.accessibleTags).not.toContain("suspended-only-tag")
      expect(body.accessibleTags).not.toContain("deleting-only-tag")
    }
  })

  it("rejects scope=group for non-members, unknown groups, and former members without leaking recipes or group tags", async () => {
    const api = setup()
    const owner = await api.signUpWithGoogle({ name: "Owner" })
    const member = await api.signUpWithGoogle({ name: "Member" })
    const outsider = await api.signUpWithGoogle({ name: "Outsider" })

    const group = await createGroup(api, owner, "Supper Club")
    await joined(api, member, group.inviteToken)

    const groupRecipe = await createDraft(
      api,
      owner,
      publishableRecipe({
        title: "Supper Club Risotto",
        cuisines: ["Italian"],
        tags: ["supper-club-secret"],
      }),
    )
    expect((await publish(api, owner, groupRecipe, "group", [group.id])).status).toBe(200)
    expect(
      (await api.call(`/api/recipes/${groupRecipe.id}/favorite`, { as: member, method: "PUT" }))
        .status,
    ).toBe(200)

    // Outsider cannot read the group scope or learn about its tags
    const outsiderRes = await api.call(`/api/recipes?scope=group&groupId=${group.id}`, {
      as: outsider,
    })
    expect(outsiderRes.status).toBe(404)
    const outsiderText = await outsiderRes.text()
    expect(outsiderText).not.toContain("Supper Club Risotto")
    expect(outsiderText).not.toContain("supper-club-secret")

    // Unknown group ID returns 404
    const missingGroupRes = await api.call("/api/recipes?scope=group&groupId=does-not-exist", {
      as: outsider,
    })
    expect(missingGroupRes.status).toBe(404)

    // Once a member leaves the group, scope=group is rejected and group tags vanish from all scopes
    expect(
      (await api.call(`/api/groups/${group.id}/leave`, { as: member, method: "POST" })).status,
    ).toBe(204)

    const formerGroupRes = await api.call(`/api/recipes?scope=group&groupId=${group.id}`, {
      as: member,
    })
    expect(formerGroupRes.status).toBe(404)
    const formerText = await formerGroupRes.text()
    expect(formerText).not.toContain("Supper Club Risotto")
    expect(formerText).not.toContain("supper-club-secret")

    const afterLeaveResults = await Promise.all(
      [
        "/api/recipes?scope=accessible",
        "/api/recipes?scope=favorites",
        `/api/recipes?scope=member&memberId=${owner}`,
      ].map(async (url) => {
        const res = await api.call(url, { as: member })
        return { status: res.status, body: await res.json<FilteredRecipesResponse>() }
      }),
    )
    for (const { status, body } of afterLeaveResults) {
      expect(status).toBe(200)
      expect(body.items.map((r) => r.title)).not.toContain("Supper Club Risotto")
      expect(body.availableOptions.tag).not.toContain("supper-club-secret")
      expect(body.accessibleTags).not.toContain("supper-club-secret")
    }
  })

  it("never leaks private, draft, or unshared-group tags in facet options while preserving visible tags per scope", async () => {
    const api = setup()
    const alice = await api.signUpWithGoogle({ name: "Alice" })
    const bob = await api.signUpWithGoogle({ name: "Bob" })

    const sharedGroup = await createGroup(api, bob, "Shared Kitchen")
    await joined(api, alice, sharedGroup.inviteToken)
    const secretGroup = await createGroup(api, bob, "Bob Secret Club")

    await createDraft(
      api,
      alice,
      publishableRecipe({
        title: "Alice Draft Pasta",
        cuisines: ["Italian"],
        tags: ["alice-draft-tag"],
      }),
    )
    const alicePrivate = await createDraft(
      api,
      alice,
      publishableRecipe({
        title: "Alice Private Quiche",
        cuisines: ["American"],
        tags: ["alice-private-tag"],
      }),
    )
    expect((await publish(api, alice, alicePrivate, "private")).status).toBe(200)

    const bobPublic = await createDraft(
      api,
      bob,
      publishableRecipe({
        title: "Bob Public Ramen",
        cuisines: ["Japanese"],
        tags: ["bob-public-tag"],
      }),
    )
    expect((await publish(api, bob, bobPublic, "public")).status).toBe(200)

    const bobShared = await createDraft(
      api,
      bob,
      publishableRecipe({
        title: "Bob Shared Baklava",
        cuisines: ["Turkish"],
        tags: ["shared-group-tag"],
      }),
    )
    expect((await publish(api, bob, bobShared, "group", [sharedGroup.id])).status).toBe(200)

    const bobPrivate = await createDraft(
      api,
      bob,
      publishableRecipe({
        title: "Bob Private Mole",
        cuisines: ["Mexican"],
        tags: ["bob-private-tag"],
      }),
    )
    expect((await publish(api, bob, bobPrivate, "private")).status).toBe(200)

    await createDraft(
      api,
      bob,
      publishableRecipe({
        title: "Bob Draft Moussaka",
        cuisines: ["Arabic"],
        tags: ["bob-draft-tag"],
      }),
    )

    const bobUnsharedGroup = await createDraft(
      api,
      bob,
      publishableRecipe({
        title: "Bob Unshared Curry",
        cuisines: ["Middle Eastern"],
        tags: ["unshared-group-tag"],
      }),
    )
    expect((await publish(api, bob, bobUnsharedGroup, "group", [secretGroup.id])).status).toBe(200)

    expect(
      (await api.call(`/api/recipes/${bobPublic.id}/favorite`, { as: alice, method: "PUT" }))
        .status,
    ).toBe(200)
    expect(
      (await api.call(`/api/recipes/${bobShared.id}/favorite`, { as: alice, method: "PUT" }))
        .status,
    ).toBe(200)

    const leakedTags = ["bob-private-tag", "bob-draft-tag", "unshared-group-tag"]
    const leakedCuisines = ["Mexican", "Arabic", "Middle Eastern"]

    const exactChecks: ReadonlyArray<{
      readonly url: string
      readonly expectedTags: readonly string[]
    }> = [
      {
        url: "/api/recipes?scope=accessible",
        expectedTags: ["alice-draft-tag", "alice-private-tag", "shared-group-tag"],
      },
      {
        url: "/api/recipes?scope=favorites",
        expectedTags: ["bob-public-tag", "shared-group-tag"],
      },
      {
        url: `/api/recipes?scope=group&groupId=${sharedGroup.id}`,
        expectedTags: ["shared-group-tag"],
      },
      {
        url: `/api/recipes?scope=member&memberId=${bob}`,
        expectedTags: ["bob-public-tag", "shared-group-tag"],
      },
    ]

    const [exactResults, publicRes] = await Promise.all([
      Promise.all(
        exactChecks.map(async ({ url, expectedTags }) => {
          const res = await api.call(url, { as: alice })
          return {
            status: res.status,
            body: await res.json<FilteredRecipesResponse>(),
            expectedTags,
          }
        }),
      ),
      api.call("/api/recipes?scope=public", { as: alice }),
    ])

    for (const { status, body, expectedTags } of exactResults) {
      expect(status).toBe(200)
      expect(body.availableOptions.tag.toSorted()).toEqual(expectedTags.toSorted())
      expect(body.accessibleTags.toSorted()).toEqual(expectedTags.toSorted())
      for (const tag of leakedTags) {
        expect(body.availableOptions.tag).not.toContain(tag)
        expect(body.accessibleTags).not.toContain(tag)
      }
      for (const cuisine of leakedCuisines) {
        expect(body.availableOptions.cuisine).not.toContain(cuisine)
      }
    }

    expect(publicRes.status).toBe(200)
    const publicBody = await publicRes.json<FilteredRecipesResponse>()
    expect(publicBody.availableOptions.tag).toContain("bob-public-tag")
    expect(publicBody.accessibleTags).toContain("bob-public-tag")
    for (const tag of [...leakedTags, "alice-draft-tag", "alice-private-tag", "shared-group-tag"]) {
      expect(publicBody.availableOptions.tag).not.toContain(tag)
      expect(publicBody.accessibleTags).not.toContain(tag)
    }
    for (const cuisine of leakedCuisines) {
      expect(publicBody.availableOptions.cuisine).not.toContain(cuisine)
    }
  })

  it("scope=public (Explore) excludes private, draft, and group-only recipes — including the viewer's own", async () => {
    const api = setup()
    const alice = await api.signUpWithGoogle({ name: "Alice" })
    const bob = await api.signUpWithGoogle({ name: "Bob" })
    const group = await createGroup(api, bob, "Family")
    await joined(api, alice, group.inviteToken)

    // Viewer's own draft and private recipe
    await createDraft(
      api,
      alice,
      publishableRecipe({ title: "Alice Draft", cuisines: ["British"], tags: ["own-draft"] }),
    )
    const alicePrivate = await createDraft(
      api,
      alice,
      publishableRecipe({ title: "Alice Private", cuisines: ["American"], tags: ["own-private"] }),
    )
    expect((await publish(api, alice, alicePrivate, "private")).status).toBe(200)

    // Other member's private and group-only recipes
    const bobPrivate = await createDraft(
      api,
      bob,
      publishableRecipe({ title: "Bob Private", cuisines: ["Mexican"], tags: ["other-private"] }),
    )
    expect((await publish(api, bob, bobPrivate, "private")).status).toBe(200)

    const bobGroupOnly = await createDraft(
      api,
      bob,
      publishableRecipe({ title: "Bob Group Only", cuisines: ["Turkish"], tags: ["group-only"] }),
    )
    expect((await publish(api, bob, bobGroupOnly, "group", [group.id])).status).toBe(200)

    // One genuine public recipe
    const bobPublic = await createDraft(
      api,
      bob,
      publishableRecipe({ title: "Bob Public", cuisines: ["Italian"], tags: ["public-tag"] }),
    )
    expect((await publish(api, bob, bobPublic, "public")).status).toBe(200)

    const res = await api.call("/api/recipes?scope=public", { as: alice })
    expect(res.status).toBe(200)
    const body = await res.json<FilteredRecipesResponse>()
    const titles = body.items.map((r) => r.title)
    expect(titles).toContain("Bob Public")
    for (const excluded of ["Alice Draft", "Alice Private", "Bob Private", "Bob Group Only"]) {
      expect(titles).not.toContain(excluded)
    }
    expect(body.availableOptions.cuisine).toContain("Italian")
    for (const excludedCuisine of ["British", "American", "Mexican", "Turkish"]) {
      expect(body.availableOptions.cuisine).not.toContain(excludedCuisine)
    }
    expect(body.availableOptions.tag).toContain("public-tag")
    expect(body.accessibleTags).toContain("public-tag")
    for (const excludedTag of ["own-draft", "own-private", "other-private", "group-only"]) {
      expect(body.availableOptions.tag).not.toContain(excludedTag)
      expect(body.accessibleTags).not.toContain(excludedTag)
    }
  })
})
