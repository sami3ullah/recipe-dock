import { describe, expect, it } from "vitest"

import { engagement, engagementOf, favorite, favorites, unfavorite } from "./engagement.ts"
import { setup } from "./harness.ts"
import { createDraft, createPublished, publish, publishableRecipe } from "./recipes.ts"

interface FavoritesPageJson {
  readonly recipes: ReadonlyArray<{ readonly id: string; readonly title: string }>
  readonly nextCursor: string | null
}

const favoriteTitles = async (api: ReturnType<typeof setup>, as: string) => {
  const res = await favorites(api, as)
  expect(res.status).toBe(200)
  return (await res.json<FavoritesPageJson>()).recipes.map(({ title }) => title)
}

describe("Favorites", () => {
  it("a Member favorites a Recipe privately", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")

    const res = await favorite(api, bilal, karahi.id)

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ favorited: true })
    expect(await engagementOf(api, aisha, karahi.id)).toMatchObject({ favorited: false })
    expect(await favoriteTitles(api, bilal)).toEqual(["Chicken karahi"])
    expect(await favoriteTitles(api, aisha)).toEqual([])
  })

  it("favoriting twice keeps one Favorite, and unfavoriting twice changes nothing", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")

    await favorite(api, bilal, karahi.id)
    expect((await favorite(api, bilal, karahi.id)).status).toBe(200)
    expect(await favoriteTitles(api, bilal)).toEqual(["Chicken karahi"])

    await unfavorite(api, bilal, karahi.id)
    const res = await unfavorite(api, bilal, karahi.id)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ favorited: false })
    expect(await favoriteTitles(api, bilal)).toEqual([])
  })

  it("an owner can Favorite their own Recipe, even a Private one", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const karahi = await createPublished(api, aisha, "private")

    expect((await favorite(api, aisha, karahi.id)).status).toBe(200)
    expect(await favoriteTitles(api, aisha)).toEqual(["Chicken karahi"])
  })

  it("the Favorites tab shows the most recently favorited first", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")
    const nihari = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Nihari" }),
    )
    await api.clock.setTime(1_000)
    await favorite(api, bilal, nihari.id)
    await api.clock.setTime(2_000)
    await favorite(api, bilal, karahi.id)

    expect(await favoriteTitles(api, bilal)).toEqual(["Chicken karahi", "Nihari"])
  })

  it("the Favorites tab pages through many Favorites", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const recipes = await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        createPublished(api, aisha, "public", publishableRecipe({ title: `Recipe ${i}` })),
      ),
    )
    // One after another, each a moment later than the last.
    await recipes.reduce(async (previous, recipe, i) => {
      await previous
      await api.clock.setTime(1_000 + i)
      await favorite(api, bilal, recipe.id)
    }, Promise.resolve())

    const first = await (await favorites(api, bilal)).json<FavoritesPageJson>()
    expect(first.recipes).toHaveLength(20)
    expect(first.nextCursor).not.toBeNull()
    const second = await (
      await favorites(api, bilal, first.nextCursor ?? "")
    ).json<FavoritesPageJson>()

    expect([...first.recipes, ...second.recipes].map(({ title }) => title)).toEqual(
      recipes.map(({ title }) => title).toReversed(),
    )
    expect(second.nextCursor).toBeNull()
  })

  it("a Member can't Favorite a Recipe they can't see, or a Draft", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const privateKarahi = await createPublished(api, aisha, "private")
    const draft = await createDraft(api, aisha, publishableRecipe())

    expect((await favorite(api, bilal, privateKarahi.id)).status).toBe(404)
    expect((await favorite(api, aisha, draft.id)).status).toBe(404)
    expect((await engagement(api, aisha, draft.id)).status).toBe(404)
  })

  it("a Favorite leaves the tab when access is lost and returns when it comes back", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")
    await favorite(api, bilal, karahi.id)

    const narrowed = await publish(api, aisha, karahi, "private")
    expect(await favoriteTitles(api, bilal)).toEqual([])
    expect((await unfavorite(api, bilal, karahi.id)).status).toBe(404)

    await publish(api, aisha, await narrowed.json(), "public")
    expect(await favoriteTitles(api, bilal)).toEqual(["Chicken karahi"])
    expect(await engagementOf(api, bilal, karahi.id)).toMatchObject({ favorited: true })
  })
})
