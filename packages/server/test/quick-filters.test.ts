import { env } from "cloudflare:workers"
import { describe, expect, it } from "vitest"

import { DEFAULT_QUICK_FILTERS, type QuickFiltersResponse } from "@recipe-dock/domain"

import { createGroup, joined } from "./groups.ts"
import { setup } from "./harness.ts"
import {
  createDraft,
  createPublished,
  json,
  newRecipe,
  publish,
  publishableRecipe,
} from "./recipes.ts"

const makeModeratorInDb = async (memberId: string) => {
  await env.DB.prepare(
    "insert into member_profile (member_id, is_moderator) values (?, 1) on conflict(member_id) do update set is_moderator = 1",
  )
    .bind(memberId)
    .run()
}

describe("Quick Filters API (/api/quick-filters)", () => {
  it("requires authentication", async () => {
    const api = setup()
    const res = await api.call("/api/quick-filters")
    expect(res.status).toBe(401)
  })

  it("returns default Quick Filters for a new Member", async () => {
    const api = setup()
    const alice = await api.signUpWithGoogle({ name: "Alice" })

    const res = await api.call("/api/quick-filters", { as: alice })
    expect(res.status).toBe(200)
    const body = await res.json<QuickFiltersResponse>()
    expect(body.customized).toBe(false)
    expect(body.items.map((c) => c.id)).toEqual(DEFAULT_QUICK_FILTERS.map((c) => c.id))
  })

  it("persists custom Quick Filters and order per Member, including 0-recipe curated options", async () => {
    const api = setup()
    const alice = await api.signUpWithGoogle({ name: "Alice" })
    const bob = await api.signUpWithGoogle({ name: "Bob" })

    const putRes = await api.call("/api/quick-filters", {
      as: alice,
      method: "PUT",
      ...json({
        items: [
          { group: "cuisine", value: "Japanese" },
          { group: "time", value: "15" },
          { group: "foodCategory", value: "Baby & Toddler Food" },
        ],
      }),
    })
    expect(putRes.status).toBe(200)

    const aliceBody = await (
      await api.call("/api/quick-filters", { as: alice })
    ).json<QuickFiltersResponse>()
    expect(aliceBody.customized).toBe(true)
    expect(aliceBody.items.map((c) => c.id)).toEqual([
      "cuisine:Japanese",
      "time:15",
      "foodCategory:Baby & Toddler Food",
    ])

    const bobBody = await (
      await api.call("/api/quick-filters", { as: bob })
    ).json<QuickFiltersResponse>()
    expect(bobBody.customized).toBe(false)
    expect(bobBody.items).toHaveLength(DEFAULT_QUICK_FILTERS.length)
  })

  it("rejects invalid curated facet values with 400", async () => {
    const api = setup()
    const alice = await api.signUpWithGoogle({ name: "Alice" })

    const res = await api.call("/api/quick-filters", {
      as: alice,
      method: "PUT",
      ...json({ items: [{ group: "cuisine", value: "Martian" }] }),
    })
    expect(res.status).toBe(400)
  })

  it("resets back to default Quick Filters via DELETE", async () => {
    const api = setup()
    const alice = await api.signUpWithGoogle({ name: "Alice" })

    await api.call("/api/quick-filters", {
      as: alice,
      method: "PUT",
      ...json({ items: [{ group: "cuisine", value: "Pakistani" }] }),
    })

    const delRes = await api.call("/api/quick-filters", { as: alice, method: "DELETE" })
    expect(delRes.status).toBe(200)
    const body = await delRes.json<QuickFiltersResponse>()
    expect(body.customized).toBe(false)
    expect(body.items.map((c) => c.id)).toEqual(DEFAULT_QUICK_FILTERS.map((c) => c.id))
  })

  it("auto-cleans pinned Tags that no longer exist on any accessible recipe", async () => {
    const api = setup()
    const alice = await api.signUpWithGoogle({ name: "Alice" })

    const tart = await createDraft(
      api,
      alice,
      newRecipe({ title: "Pumpkin Tart", tags: ["seasonal"] }),
    )

    await api.call("/api/quick-filters", {
      as: alice,
      method: "PUT",
      ...json({
        items: [
          { group: "cuisine", value: "Pakistani" },
          { group: "tag", value: "seasonal" },
        ],
      }),
    })

    const beforeBody = await (
      await api.call("/api/quick-filters", { as: alice })
    ).json<QuickFiltersResponse>()
    expect(beforeBody.items.map((c) => c.id)).toEqual(["cuisine:Pakistani", "tag:seasonal"])

    // Delete the recipe -> no accessible recipe has tag "seasonal" anymore
    await api.call(`/api/recipes/${tart.id}`, { as: alice, method: "DELETE" })

    // Pinned Tag is automatically cleaned up, while 0-recipe curated Cuisine stays
    const afterBody = await (
      await api.call("/api/quick-filters", { as: alice })
    ).json<QuickFiltersResponse>()
    expect(afterBody.items.map((c) => c.id)).toEqual(["cuisine:Pakistani"])
  })

  it("retains pinned Tags from visible Public recipes and prunes private or deleted ones", async () => {
    const api = setup()
    const alice = await api.signUpWithGoogle({ name: "Alice" })
    const bob = await api.signUpWithGoogle({ name: "Bob" })

    const bobPublic = await createPublished(
      api,
      bob,
      "public",
      publishableRecipe({ title: "Street Tacos", tags: ["street-food"] }),
    )
    await createPublished(
      api,
      bob,
      "private",
      publishableRecipe({ title: "Secret Stew", tags: ["secret-only"] }),
    )

    const putRes = await api.call("/api/quick-filters", {
      as: alice,
      method: "PUT",
      ...json({
        items: [
          { group: "tag", value: "street-food" },
          { group: "tag", value: "secret-only" },
        ],
      }),
    })
    expect(putRes.status).toBe(200)
    const savedBody = await putRes.json<QuickFiltersResponse>()
    expect(savedBody.items.map((c) => c.id)).toEqual(["tag:street-food"])

    // Once Bob makes the public recipe private, Alice's pinned tag auto-cleans
    expect((await publish(api, bob, bobPublic, "private")).status).toBe(200)
    const afterPrivate = await (
      await api.call("/api/quick-filters", { as: alice })
    ).json<QuickFiltersResponse>()
    expect(afterPrivate.items).toEqual([])
  })

  it("prunes pinned Tags from unshared groups, suspended/deleting members, and groups the viewer leaves", async () => {
    const api = setup()
    const alice = await api.signUpWithGoogle({ name: "Alice" })
    const bob = await api.signUpWithGoogle({ name: "Bob" })
    const suspended = await api.signUpWithGoogle({ name: "Suspended" })
    const mod = await api.signUpWithGoogle({ name: "Moderator" })
    await makeModeratorInDb(mod)

    const sharedGroup = await createGroup(api, bob, "Shared")
    await joined(api, alice, sharedGroup.inviteToken)
    const secretGroup = await createGroup(api, bob, "Secret")

    await createPublished(
      api,
      bob,
      "group",
      publishableRecipe({ title: "Shared Stew", tags: ["shared-only"] }),
      [sharedGroup.id],
    )
    await createPublished(
      api,
      bob,
      "group",
      publishableRecipe({ title: "Secret Stew", tags: ["unshared-group-only"] }),
      [secretGroup.id],
    )
    await createDraft(api, bob, publishableRecipe({ title: "Bob Draft", tags: ["bob-draft-only"] }))
    await createPublished(
      api,
      suspended,
      "public",
      publishableRecipe({ title: "Suspended Public", tags: ["suspended-tag"] }),
    )
    expect(
      (
        await api.call(`/api/moderation/members/${suspended}/suspend`, {
          as: mod,
          method: "POST",
          ...json({ reason: "Abuse" }),
        })
      ).status,
    ).toBe(200)

    const putRes = await api.call("/api/quick-filters", {
      as: alice,
      method: "PUT",
      ...json({
        items: [
          { group: "tag", value: "shared-only" },
          { group: "tag", value: "unshared-group-only" },
          { group: "tag", value: "bob-draft-only" },
          { group: "tag", value: "suspended-tag" },
        ],
      }),
    })
    expect(putRes.status).toBe(200)
    const saved = await putRes.json<QuickFiltersResponse>()
    expect(saved.items.map((c) => c.id)).toEqual(["tag:shared-only"])

    // Once Alice leaves the shared group, the pinned group-only tag auto-cleans
    expect(
      (await api.call(`/api/groups/${sharedGroup.id}/leave`, { as: alice, method: "POST" })).status,
    ).toBe(204)
    const afterLeave = await (
      await api.call("/api/quick-filters", { as: alice })
    ).json<QuickFiltersResponse>()
    expect(afterLeave.items).toEqual([])
  })
})
