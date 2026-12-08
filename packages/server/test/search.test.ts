import { describe, expect, it } from "vitest"

import { favorite } from "./engagement.ts"
import { createGroup, joined } from "./groups.ts"
import { setup } from "./harness.ts"
import {
  createDraft,
  createPublished,
  deleteRecipe,
  publishableRecipe,
  type RecipeSummaryJson,
  restore,
  unpublish,
} from "./recipes.ts"

interface SearchEntryJson {
  readonly recipe: RecipeSummaryJson
  readonly author: {
    readonly id: string
    readonly displayName: string
    readonly country: string | null
  }
}

interface SearchPageJson {
  readonly recipes: ReadonlyArray<SearchEntryJson>
  readonly totalCount: number
  readonly nextCursor: string | null
}

interface SuggestionsJson {
  readonly count: number
  readonly recipes: ReadonlyArray<SearchEntryJson>
  readonly tags: ReadonlyArray<string>
  readonly ingredients: ReadonlyArray<string>
  readonly people: ReadonlyArray<{
    readonly id: string
    readonly displayName: string
    readonly country: string | null
  }>
}

const search = async (
  api: ReturnType<typeof setup>,
  as: string,
  params: {
    readonly q: string
    readonly groupId?: string
    readonly totalTime?: string
    readonly cursor?: string
  },
): Promise<SearchPageJson> => {
  const qs = new URLSearchParams({ q: params.q })
  if (params.groupId !== undefined) qs.set("groupId", params.groupId)
  if (params.totalTime !== undefined) qs.set("totalTime", params.totalTime)
  if (params.cursor !== undefined) qs.set("cursor", params.cursor)
  const res = await api.call(`/api/search?${qs.toString()}`, { as })
  if (!res.ok) throw new Error(`search failed: ${res.status} ${await res.text()}`)
  return res.json<SearchPageJson>()
}

const suggestions = async (
  api: ReturnType<typeof setup>,
  as: string,
  params: { readonly q: string; readonly groupId?: string; readonly totalTime?: string },
): Promise<SuggestionsJson> => {
  const qs = new URLSearchParams({ q: params.q })
  if (params.groupId !== undefined) qs.set("groupId", params.groupId)
  if (params.totalTime !== undefined) qs.set("totalTime", params.totalTime)
  const res = await api.call(`/api/search/suggestions?${qs.toString()}`, { as })
  if (!res.ok) throw new Error(`suggestions failed: ${res.status} ${await res.text()}`)
  return res.json<SuggestionsJson>()
}

const ids = (page: SearchPageJson) => page.recipes.map((entry) => entry.recipe.id)

const ing = (id: string, name: string) => ({
  id,
  sectionId: null,
  quantity: null,
  unit: null,
  name,
  note: "",
  optional: false,
  linkedRecipeId: null,
})

describe("Search matching", () => {
  it("matches word prefixes across title, Ingredient names, Tags and author name, and never searches Drafts, Deleted or Step text", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal Tariq" })

    const karahi = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({
        title: "Chicken Karahi",
        ingredients: [ing("i1", "ginger julienne"), ing("i2", "coriander leaves")],
        tags: ["weeknight", "pakistani"],
        steps: [{ id: "s1", text: "Simmer with secretstepword until glossy.", ingredients: [] }],
      }),
    )

    // Draft with matching title must never appear, even for its owner.
    const draft = await createDraft(
      api,
      aisha,
      publishableRecipe({ title: "Chicken Draft", tags: ["pakistani"] }),
    )

    // Another member's Private recipe must never appear to Bilal.
    const secret = await createPublished(
      api,
      aisha,
      "private",
      publishableRecipe({ title: "Chicken Secret" }),
    )

    // Prefix matching on title
    expect(ids(await search(api, bilal, { q: "chick" }))).toEqual([karahi.id])
    expect(ids(await search(api, bilal, { q: "chick kar" }))).toEqual([karahi.id])
    // Substring in the middle of a word must NOT match
    expect(ids(await search(api, bilal, { q: "hick" }))).toEqual([])
    // Ingredient name
    expect(ids(await search(api, bilal, { q: "ging" }))).toEqual([karahi.id])
    // Tag
    expect(ids(await search(api, bilal, { q: "weekn" }))).toEqual([karahi.id])
    // Author name
    expect(ids(await search(api, bilal, { q: "aish" }))).toEqual([karahi.id])
    // Cross-field AND (title + author)
    expect(ids(await search(api, bilal, { q: "chick aish" }))).toEqual([karahi.id])
    // Step text is never searched
    expect(ids(await search(api, bilal, { q: "secretstepword" }))).toEqual([])
    // Owner sees their Published Private recipe, never their Draft
    expect(ids(await search(api, aisha, { q: "chick" }))).toContain(secret.id)
    expect(ids(await search(api, aisha, { q: "chick" }))).not.toContain(draft.id)

    // Updating author display name updates author search
    const rename = await api.call("/api/me", {
      method: "PATCH",
      as: aisha,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ displayName: "Nani Aisha" }),
    })
    expect(rename.status).toBe(200)
    expect(ids(await search(api, bilal, { q: "nani" }))).toEqual([karahi.id])

    // Unpublishing removes it from search
    await unpublish(api, aisha, karahi.id)
    expect(ids(await search(api, aisha, { q: "karahi" }))).toEqual([])

    // Deleting removes it; restoring a Published Recipe brings it back
    await deleteRecipe(api, aisha, secret.id)
    expect(ids(await search(api, aisha, { q: "secret" }))).toEqual([])
    await restore(api, aisha, secret.id)
    expect(ids(await search(api, aisha, { q: "secret" }))).toEqual([secret.id])
  })

  it("requires a signed-in Member", async () => {
    const api = setup()
    expect((await api.call("/api/search?q=daal")).status).toBe(401)
    expect((await api.call("/api/search/suggestions?q=daal")).status).toBe(401)
  })
})

describe("Search ranking", () => {
  it("ranks own > Group > Public, and within each tier title matches first, then newest", async () => {
    const api = setup()
    const viewer = await api.signUpWithGoogle({ name: "Viewer" })
    const family = await api.signUpWithGoogle({ name: "Family Cook" })
    const stranger = await api.signUpWithGoogle({ name: "Stranger Cook" })
    const group = await createGroup(api, viewer, "Family")
    await joined(api, family, group.inviteToken)

    // Own tier: older title match, newer title match, newer ingredient-only match
    await api.clock.setTime(Date.UTC(2027, 0, 1))
    const ownTitleOld = await createPublished(
      api,
      viewer,
      "private",
      publishableRecipe({ title: "Mango Lassi" }),
    )
    await api.clock.setTime(Date.UTC(2027, 0, 2))
    const ownTitleNew = await createPublished(
      api,
      viewer,
      "private",
      publishableRecipe({ title: "Mango Chutney" }),
    )
    await api.clock.setTime(Date.UTC(2027, 0, 10))
    const ownIngOnly = await createPublished(
      api,
      viewer,
      "private",
      publishableRecipe({ title: "Summer Salad", ingredients: [ing("i1", "ripe mango")] }),
    )

    // Group tier: title match vs ingredient-only match
    await api.clock.setTime(Date.UTC(2027, 0, 3))
    const groupTitle = await createPublished(
      api,
      family,
      "group",
      publishableRecipe({ title: "Mango Kulfi" }),
      [group.id],
    )
    await api.clock.setTime(Date.UTC(2027, 0, 11))
    const groupIngOnly = await createPublished(
      api,
      family,
      "group",
      publishableRecipe({ title: "Fruit Bowl", ingredients: [ing("i1", "mango cubes")] }),
      [group.id],
    )

    // Public tier: title match vs tag-only match
    await api.clock.setTime(Date.UTC(2027, 0, 4))
    const publicTitle = await createPublished(
      api,
      stranger,
      "public",
      publishableRecipe({ title: "Mango Sorbet" }),
    )
    await api.clock.setTime(Date.UTC(2027, 0, 12))
    const publicTagOnly = await createPublished(
      api,
      stranger,
      "public",
      publishableRecipe({ title: "Cold Dessert", tags: ["mango"] }),
    )

    const page = await search(api, viewer, { q: "mango" })
    expect(page.totalCount).toBe(7)
    expect(ids(page)).toEqual([
      ownTitleNew.id,
      ownTitleOld.id,
      ownIngOnly.id,
      groupTitle.id,
      groupIngOnly.id,
      publicTitle.id,
      publicTagOnly.id,
    ])
  })
})

describe("Group-scoped search", () => {
  it("limits results to Published Recipes shared to that Group and refuses non-members", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const outsider = await api.signUpWithGoogle({ name: "Outsider" })
    const groupA = await createGroup(api, aisha, "Group A")
    const groupB = await createGroup(api, aisha, "Group B")
    await joined(api, bilal, groupA.inviteToken)

    const inA = await createPublished(
      api,
      aisha,
      "group",
      publishableRecipe({ title: "Family Biryani" }),
      [groupA.id],
    )
    await createPublished(api, aisha, "group", publishableRecipe({ title: "Other Biryani" }), [
      groupB.id,
    ])
    await createPublished(api, aisha, "public", publishableRecipe({ title: "Public Biryani" }))

    const res = await search(api, bilal, { q: "biryani", groupId: groupA.id })
    expect(ids(res)).toEqual([inA.id])
    expect(res.totalCount).toBe(1)

    const forbidden = await api.call(`/api/search?q=biryani&groupId=${groupA.id}`, { as: outsider })
    expect(forbidden.status).toBe(404)
  })
})

describe("Search with Total Time chips", () => {
  it("filters search results by every chip range", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha" })

    const t15 = await createPublished(
      api,
      aisha,
      "private",
      publishableRecipe({ title: "Soup 15", totalTime: 15 }),
    )
    const t30 = await createPublished(
      api,
      aisha,
      "private",
      publishableRecipe({ title: "Soup 30", totalTime: 30 }),
    )
    const t45 = await createPublished(
      api,
      aisha,
      "private",
      publishableRecipe({ title: "Soup 45", totalTime: 45 }),
    )
    const t60 = await createPublished(
      api,
      aisha,
      "private",
      publishableRecipe({ title: "Soup 60", totalTime: 60 }),
    )
    const t120 = await createPublished(
      api,
      aisha,
      "private",
      publishableRecipe({ title: "Soup 120", totalTime: 120 }),
    )
    const t180 = await createPublished(
      api,
      aisha,
      "private",
      publishableRecipe({ title: "Soup 180", totalTime: 180 }),
    )

    expect(new Set(ids(await search(api, aisha, { q: "soup", totalTime: "15m" })))).toEqual(
      new Set([t15.id]),
    )
    expect(new Set(ids(await search(api, aisha, { q: "soup", totalTime: "30m" })))).toEqual(
      new Set([t15.id, t30.id]),
    )
    expect(new Set(ids(await search(api, aisha, { q: "soup", totalTime: "1h" })))).toEqual(
      new Set([t15.id, t30.id, t45.id, t60.id]),
    )
    expect(new Set(ids(await search(api, aisha, { q: "soup", totalTime: "1-2h" })))).toEqual(
      new Set([t120.id]),
    )
    expect(new Set(ids(await search(api, aisha, { q: "soup", totalTime: "2h+" })))).toEqual(
      new Set([t180.id]),
    )
  })
})

describe("Search suggestions", () => {
  it("returns count plus matching Recipes, Tags, Ingredients and people", async () => {
    const api = setup()
    const cardamon = await api.signUpWithGoogle({ name: "Cardamom Chef" })
    const viewer = await api.signUpWithGoogle({ name: "Viewer" })

    const chai = await createPublished(
      api,
      cardamon,
      "public",
      publishableRecipe({
        title: "Cardamom Chai",
        ingredients: [ing("i1", "cardamom pods"), ing("i2", "black tea")],
        tags: ["cardamom", "tea"],
      }),
    )

    const result = await suggestions(api, viewer, { q: "card" })
    expect(result.count).toBe(1)
    expect(result.recipes.map((r) => r.recipe.id)).toEqual([chai.id])
    expect(result.tags).toEqual(["cardamom"])
    expect(result.ingredients).toEqual(["cardamom pods"])
    expect(result.people.map((p) => p.displayName)).toEqual(["Cardamom Chef"])
  })
})

describe("Total Time chips on every list", () => {
  it("filters My Recipes, Favorites, Group Pages and Explore by every chip range", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha" })
    const group = await createGroup(api, aisha, "Family")

    const times = [15, 30, 45, 60, 120, 180] as const
    const created = await Promise.all(
      times.map(async (totalTime) => {
        const recipe = await createPublished(
          api,
          aisha,
          "public",
          publishableRecipe({ title: `Dish ${totalTime}`, totalTime }),
          [group.id],
        )
        await favorite(api, aisha, recipe.id)
        return [totalTime, recipe.id] as const
      }),
    )
    const byTime = new Map<number, string>(created)
    const allIds = new Set(byTime.values())
    const idOf = (minutes: number) => byTime.get(minutes)!

    // Also create a Draft with no totalTime: never matches any chip on My Recipes.
    const noTimeDraft = await createDraft(
      api,
      aisha,
      publishableRecipe({ title: "No Time Draft", totalTime: null }),
    )

    const expected: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
      ["15m", [idOf(15)]],
      ["30m", [idOf(15), idOf(30)]],
      ["1h", [idOf(15), idOf(30), idOf(45), idOf(60)]],
      ["1-2h", [idOf(120)]],
      ["2h+", [idOf(180)]],
    ]

    await Promise.all(
      expected.map(async ([chip, want]) => {
        const wantSet = new Set(want)

        const [mineRes, favsRes, grpRes, feedRes] = await Promise.all([
          api.call(`/api/me/recipes?totalTime=${encodeURIComponent(chip)}`, { as: aisha }),
          api.call(`/api/me/favorites?totalTime=${encodeURIComponent(chip)}`, { as: aisha }),
          api.call(`/api/groups/${group.id}/recipes?totalTime=${encodeURIComponent(chip)}`, {
            as: aisha,
          }),
          api.call(`/api/public-feed?totalTime=${encodeURIComponent(chip)}`, { as: aisha }),
        ])
        const [mine, favs, grp, feed] = await Promise.all([
          mineRes.json<{ recipes: ReadonlyArray<RecipeSummaryJson> }>(),
          favsRes.json<{ recipes: ReadonlyArray<RecipeSummaryJson> }>(),
          grpRes.json<{ recipes: ReadonlyArray<{ recipe: RecipeSummaryJson }> }>(),
          feedRes.json<{ recipes: ReadonlyArray<{ recipe: RecipeSummaryJson }> }>(),
        ])

        expect(new Set(mine.recipes.map((r) => r.id))).toEqual(wantSet)
        expect(mine.recipes.map((r) => r.id)).not.toContain(noTimeDraft.id)
        expect(new Set(favs.recipes.map((r) => r.id))).toEqual(wantSet)
        expect(new Set(grp.recipes.map((r) => r.recipe.id))).toEqual(wantSet)
        const feedIds = feed.recipes.map((r) => r.recipe.id).filter((id) => allIds.has(id))
        expect(new Set(feedIds)).toEqual(wantSet)
      }),
    )
  })
})
