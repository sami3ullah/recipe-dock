import { describe, expect, it } from "vitest"

import { engagement, engagementOf, like, likers, unlike } from "./engagement.ts"
import { setup } from "./harness.ts"
import { createDraft, createPublished, publish, publishableRecipe } from "./recipes.ts"

describe("Likes", () => {
  it("a Member likes a Public Recipe and everyone who can see it sees the count", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const sana = await api.signUpWithGoogle({ name: "Sana" })
    const karahi = await createPublished(api, aisha, "public")

    expect((await like(api, bilal, karahi.id)).status).toBe(200)

    expect(await engagementOf(api, bilal, karahi.id)).toMatchObject({ likeCount: 1, liked: true })
    expect(await engagementOf(api, sana, karahi.id)).toMatchObject({ likeCount: 1, liked: false })
    expect(await engagementOf(api, aisha, karahi.id)).toMatchObject({ likeCount: 1 })
  })

  it("liking twice counts once", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")

    await like(api, bilal, karahi.id)
    const res = await like(api, bilal, karahi.id)

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ likeCount: 1, liked: true })
  })

  it("a Member takes back a Like, and unliking again changes nothing", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")
    await like(api, bilal, karahi.id)

    await unlike(api, bilal, karahi.id)
    const res = await unlike(api, bilal, karahi.id)

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ likeCount: 0, liked: false })
  })

  it("an owner can't Like their own Recipe", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const karahi = await createPublished(api, aisha, "public")

    const res = await like(api, aisha, karahi.id)

    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ _tag: "CannotLikeOwnRecipe" })
    expect(await engagementOf(api, aisha, karahi.id)).toMatchObject({ likeCount: 0 })
  })

  it("a Member can't Like a Recipe they can't see", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const privateKarahi = await createPublished(api, aisha, "private")

    expect((await like(api, bilal, privateKarahi.id)).status).toBe(404)
    expect((await engagement(api, bilal, privateKarahi.id)).status).toBe(404)
    expect((await like(api, bilal, "no-such-recipe")).status).toBe(404)
  })

  it("a Draft has no Likes, not even for its owner", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha, publishableRecipe())

    expect((await engagement(api, aisha, draft.id)).status).toBe(404)
    expect((await likers(api, aisha, draft.id)).status).toBe(404)
  })

  it("only the owner sees who liked their Recipe, most recent first", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const sana = await api.signUpWithGoogle({ name: "Sana" })
    const karahi = await createPublished(api, aisha, "public")
    await api.clock.setTime(1_000)
    await like(api, bilal, karahi.id)
    await api.clock.setTime(2_000)
    await like(api, sana, karahi.id)

    const res = await likers(api, aisha, karahi.id)

    expect(res.status).toBe(200)
    const list = await res.json<ReadonlyArray<{ displayName: string }>>()
    expect(list.map(({ displayName }) => displayName)).toEqual(["Sana", "Bilal"])

    const refused = await likers(api, bilal, karahi.id)
    expect(refused.status).toBe(403)
    expect(await refused.json()).toMatchObject({ _tag: "LikersAreOwnerOnly" })
  })

  it("a Member who loses access keeps their Like, and the count stays whole for others", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")
    await like(api, bilal, karahi.id)

    // Narrowing to Private takes the Recipe away from Bilal.
    const narrowed = await publish(api, aisha, karahi, "private")
    expect(narrowed.status).toBe(200)

    expect((await engagement(api, bilal, karahi.id)).status).toBe(404)
    expect((await unlike(api, bilal, karahi.id)).status).toBe(404)
    expect(await engagementOf(api, aisha, karahi.id)).toMatchObject({ likeCount: 1 })

    // Back to Public: Bilal's Like is still his.
    await publish(api, aisha, await narrowed.json(), "public")
    expect(await engagementOf(api, bilal, karahi.id)).toMatchObject({ likeCount: 1, liked: true })
  })
})
