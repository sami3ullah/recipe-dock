import { env } from "cloudflare:workers"
import { describe, expect, it } from "vitest"

import { createGroup, joined } from "./groups.ts"
import { setup } from "./harness.ts"
import { createDraft, createPublished, newRecipe, publishableRecipe } from "./recipes.ts"

const json = (body: unknown): RequestInit => ({
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
})

describe("Editing the display name", () => {
  it("a Member renames themselves and sees the new name as their profile", async () => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({ name: "Aisha Khan" })

    const res = await call("/api/me", {
      as: member,
      method: "PATCH",
      ...json({ displayName: "Nani" }),
    })

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ displayName: "Nani" })
    expect(await (await call("/api/me", { as: member })).json()).toMatchObject({
      displayName: "Nani",
    })
  })

  it("is trimmed", async () => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({ name: "Aisha Khan" })

    const res = await call("/api/me", {
      as: member,
      method: "PATCH",
      ...json({ displayName: "  Aisha  " }),
    })

    expect(await res.json()).toMatchObject({ displayName: "Aisha" })
  })

  it.each([
    ["empty", ""],
    ["only spaces", "   "],
    ["41 characters", "a".repeat(41)],
  ])("is refused when %s", async (_, displayName) => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({ name: "Aisha Khan" })

    const res = await call("/api/me", { as: member, method: "PATCH", ...json({ displayName }) })

    expect(res.status).toBe(400)
    expect(await (await call("/api/me", { as: member })).json()).toMatchObject({
      displayName: "Aisha Khan",
    })
  })

  it("may be 40 characters, not counting surrounding spaces", async () => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({ name: "Aisha Khan" })

    const res = await call("/api/me", {
      as: member,
      method: "PATCH",
      ...json({ displayName: ` ${"a".repeat(40)} ` }),
    })

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ displayName: "a".repeat(40) })
  })

  it("does not have to be unique", async () => {
    const { signUpWithGoogle, call } = setup()
    const aisha = await signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await signUpWithGoogle({ name: "Bilal" })

    await call("/api/me", { as: aisha, method: "PATCH", ...json({ displayName: "Nani" }) })
    const res = await call("/api/me", {
      as: bilal,
      method: "PATCH",
      ...json({ displayName: "Nani" }),
    })

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ displayName: "Nani" })
  })

  it("follows Google until the Member edits it", async () => {
    const { signUpWithGoogle, call } = setup()
    const sub = crypto.randomUUID()
    const member = await signUpWithGoogle({ sub, name: "Aisha Khan" })

    await signUpWithGoogle({ sub, name: "Aisha K." })

    expect(await (await call("/api/me", { as: member })).json()).toMatchObject({
      displayName: "Aisha K.",
    })
  })

  it("is never overwritten by Google once the Member has edited it", async () => {
    const { signUpWithGoogle, call } = setup()
    const sub = crypto.randomUUID()
    const member = await signUpWithGoogle({ sub, name: "Aisha Khan" })
    await call("/api/me", { as: member, method: "PATCH", ...json({ displayName: "Nani" }) })

    await signUpWithGoogle({
      sub,
      name: "Aisha K.",
      image: "https://lh3.googleusercontent.com/a/new",
    })

    expect(await (await call("/api/me", { as: member })).json()).toMatchObject({
      displayName: "Nani",
      // The avatar still follows Google.
      avatarUrl: "https://lh3.googleusercontent.com/a/new",
    })
  })
})

describe("Country", () => {
  it("is empty until the Member picks one", async () => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({ name: "Aisha Khan" })

    expect(await (await call("/api/me", { as: member })).json()).toMatchObject({ country: null })
  })

  it("a Member picks a country from the list, and can remove it again", async () => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({ name: "Aisha Khan" })

    const picked = await call("/api/me", {
      as: member,
      method: "PATCH",
      ...json({ country: "PK" }),
    })
    expect(await picked.json()).toMatchObject({ country: "PK", displayName: "Aisha Khan" })

    const removed = await call("/api/me", {
      as: member,
      method: "PATCH",
      ...json({ country: null }),
    })
    expect(await removed.json()).toMatchObject({ country: null })
  })

  it("changing the country keeps an edited display name", async () => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({ name: "Aisha Khan" })
    await call("/api/me", { as: member, method: "PATCH", ...json({ displayName: "Nani" }) })

    const res = await call("/api/me", { as: member, method: "PATCH", ...json({ country: "GB" }) })

    expect(await res.json()).toMatchObject({ displayName: "Nani", country: "GB" })
  })

  it.each([
    ["not on the list", "XX"],
    ["a name instead of a code", "Pakistan"],
  ])("is refused when %s", async (_, country) => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({ name: "Aisha Khan" })

    const res = await call("/api/me", { as: member, method: "PATCH", ...json({ country }) })

    expect(res.status).toBe(400)
  })
})

describe("Editing a profile", () => {
  it("needs a signed-in Member", async () => {
    const { call } = setup()

    const res = await call("/api/me", { method: "PATCH", ...json({ displayName: "Mallory" }) })

    expect(res.status).toBe(401)
  })
})

describe("Member Profile", () => {
  it("shows another Member's name, avatar and country, never their email", async () => {
    const { signUpWithGoogle, call } = setup()
    const aisha = await signUpWithGoogle({
      name: "Aisha Khan",
      email: "aisha@example.com",
      image: "https://lh3.googleusercontent.com/a/aisha",
    })
    const bilal = await signUpWithGoogle({ name: "Bilal" })
    await call("/api/me", {
      as: aisha,
      method: "PATCH",
      ...json({ displayName: "Nani", country: "PK" }),
    })

    const res = await call(`/api/members/${aisha}`, { as: bilal })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      id: aisha,
      displayName: "Nani",
      avatarUrl: "https://lh3.googleusercontent.com/a/aisha",
      country: "PK",
    })
  })

  it("is not found for a Member who does not exist", async () => {
    const { signUpWithGoogle, call } = setup()
    const bilal = await signUpWithGoogle({ name: "Bilal" })

    const res = await call("/api/members/nobody", { as: bilal })

    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ _tag: "MemberNotFound" })
  })

  it("needs a signed-in Member", async () => {
    const { signUpWithGoogle, call } = setup()
    const aisha = await signUpWithGoogle({ name: "Aisha Khan" })

    const res = await call(`/api/members/${aisha}`)

    expect(res.status).toBe(401)
  })
})

const makeModeratorInDb = async (memberId: string) => {
  await env.DB.prepare(
    "insert into member_profile (member_id, is_moderator) values (?, 1) on conflict(member_id) do update set is_moderator = 1",
  )
    .bind(memberId)
    .run()
}

describe("Member Profile Recipes", () => {
  it("lists only visible Published Recipes for each viewer (own, shared Group, Public; never Draft, Private, Deleted or Hidden)", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const sana = await api.signUpWithGoogle({ name: "Sana" })
    const mod = await api.signUpWithGoogle({ name: "Moderator" })
    await makeModeratorInDb(mod)

    const family = await createGroup(api, aisha, "Khan Family")
    await joined(api, bilal, family.inviteToken)

    // Draft (never shown on Member Profile, even to owner)
    await createDraft(api, aisha, newRecipe({ title: "Secret Draft" }))
    // Private Published (shown only to owner)
    const privateRecipe = await createPublished(
      api,
      aisha,
      "private",
      publishableRecipe({ title: "Private Soup", totalTime: 30 }),
    )
    // Group Published (shown to owner and Bilal, not Sana)
    const groupRecipe = await createPublished(
      api,
      aisha,
      "group",
      publishableRecipe({ title: "Family Biryani", totalTime: 60 }),
      [family.id],
    )
    // Public Published (shown to everyone)
    const publicRecipe = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Public Chutney", totalTime: 15 }),
    )
    // Deleted Published (never shown)
    const deletedRecipe = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Deleted Stew", totalTime: 45 }),
    )
    await api.call(`/api/recipes/${deletedRecipe.id}`, { as: aisha, method: "DELETE" })
    // Moderator-hidden Public Recipe (never shown on Member Profile)
    const hiddenRecipe = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Hidden Spam", totalTime: 15 }),
    )
    const reportRes = await api.call(`/api/recipes/${hiddenRecipe.id}/reports`, {
      as: sana,
      method: "POST",
      ...json({ reason: "spam", details: "spam" }),
    })
    const report = await reportRes.json<{ id: string }>()
    await api.call(`/api/moderation/reports/${report.id}/hide`, {
      as: mod,
      method: "POST",
      ...json({ reason: "spam" }),
    })

    // Owner sees their Private, Group, and Public Published Recipes (no Draft, Deleted, or Hidden)
    const asOwner = await api.call(`/api/members/${aisha}/recipes`, { as: aisha })
    expect(asOwner.status).toBe(200)
    const ownerBody = await asOwner.json<{ recipes: Array<{ id: string; title: string }> }>()
    expect(ownerBody.recipes.map((r) => r.id).toSorted()).toEqual(
      [privateRecipe.id, groupRecipe.id, publicRecipe.id].toSorted(),
    )

    // Group member sees Group + Public
    const asBilal = await api.call(`/api/members/${aisha}/recipes`, { as: bilal })
    expect(asBilal.status).toBe(200)
    const bilalBody = await asBilal.json<{ recipes: Array<{ id: string; title: string }> }>()
    expect(bilalBody.recipes.map((r) => r.id).toSorted()).toEqual(
      [groupRecipe.id, publicRecipe.id].toSorted(),
    )

    // Outsider sees only Public
    const asSana = await api.call(`/api/members/${aisha}/recipes`, { as: sana })
    expect(asSana.status).toBe(200)
    const sanaBody = await asSana.json<{ recipes: Array<{ id: string; title: string }> }>()
    expect(sanaBody.recipes.map((r) => r.id)).toEqual([publicRecipe.id])
  })

  it("filters by Total Time range", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })

    const quick = await createPublished(api, aisha, "public", {
      ...publishableRecipe(),
      title: "Quick Toast",
      totalTime: 15,
    })
    const medium = await createPublished(api, aisha, "public", {
      ...publishableRecipe(),
      title: "Medium Pasta",
      totalTime: 45,
    })
    const slow = await createPublished(api, aisha, "public", {
      ...publishableRecipe(),
      title: "Slow Nihari",
      totalTime: 180,
    })

    const under15 = await api.call(`/api/members/${aisha}/recipes?totalTime=15m`, { as: bilal })
    expect(under15.status).toBe(200)
    expect(
      (await under15.json<{ recipes: Array<{ id: string }> }>()).recipes.map((r) => r.id),
    ).toEqual([quick.id])

    const under1h = await api.call(`/api/members/${aisha}/recipes?totalTime=1h`, {
      as: bilal,
    })
    expect(under1h.status).toBe(200)
    expect(
      (await under1h.json<{ recipes: Array<{ id: string }> }>()).recipes
        .map((r) => r.id)
        .toSorted(),
    ).toEqual([quick.id, medium.id].toSorted())

    const over2h = await api.call(`/api/members/${aisha}/recipes?totalTime=2h%2B`, { as: bilal })
    expect(over2h.status).toBe(200)
    expect(
      (await over2h.json<{ recipes: Array<{ id: string }> }>()).recipes.map((r) => r.id),
    ).toEqual([slow.id])
  })

  it("returns 404 when the Member is suspended or pending Account Deletion", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const mod = await api.signUpWithGoogle({ name: "Moderator" })
    await makeModeratorInDb(mod)

    await createPublished(api, aisha, "public", publishableRecipe({ title: "Public Dish" }))

    // Suspend Aisha
    await api.call(`/api/moderation/members/${aisha}/suspend`, {
      as: mod,
      method: "POST",
      ...json({ reason: "Abuse" }),
    })

    const suspendedRes = await api.call(`/api/members/${aisha}/recipes`, { as: bilal })
    expect(suspendedRes.status).toBe(404)

    // Schedule Account Deletion for another Member
    const sana = await api.signUpWithGoogle({ name: "Sana" })
    await createPublished(api, sana, "public", publishableRecipe({ title: "Sana Dish" }))
    await api.call("/api/me/delete-account", {
      as: sana,
      method: "POST",
      ...json({ confirmation: "delete" }),
    })

    const pendingRes = await api.call(`/api/members/${sana}/recipes`, { as: bilal })
    expect(pendingRes.status).toBe(404)
  })
})
