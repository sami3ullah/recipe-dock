import { describe, expect, it } from "vitest"

import {
  engagement,
  engagementOf,
  favorite,
  favorites,
  like,
  postComment,
  thread,
} from "./engagement.ts"
import { createGroup, joined } from "./groups.ts"
import { setup } from "./harness.ts"
import { uploadCoverPhoto } from "./photos.ts"
import {
  createDraft,
  createPublished,
  deleteRecipe,
  open,
  publish,
  publishableRecipe,
  type RecipeJson,
  type RecipeSummaryJson,
  restore,
  save,
  unpublish,
} from "./recipes.ts"

interface PublicFeedEntryJson {
  readonly recipe: RecipeSummaryJson
  readonly author: {
    readonly id: string
    readonly displayName: string
    readonly country: string | null
  }
  readonly firstPublicAt: number
}

interface PublicFeedPageJson {
  readonly recipes: ReadonlyArray<PublicFeedEntryJson>
  readonly nextCursor: string | null
}

const publicFeed = async (
  api: ReturnType<typeof setup>,
  as: string,
  cursor?: string,
): Promise<PublicFeedPageJson> => {
  const query = cursor === undefined ? "" : `?cursor=${encodeURIComponent(cursor)}`
  const res = await api.call(`/api/public-feed${query}`, { as })
  if (!res.ok) throw new Error(`public feed failed: ${res.status} ${await res.text()}`)
  return res.json<PublicFeedPageJson>()
}

const only = (page: PublicFeedPageJson, ids: ReadonlyArray<string>) =>
  page.recipes.map((entry) => entry.recipe.id).filter((id) => ids.includes(id))

describe("Public Feed", () => {
  it("lists Public Recipes ordered by when each first became Public, newest first", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal Khan" })

    await api.clock.setTime(Date.UTC(2027, 0, 1))
    const first = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Nihari" }),
    )

    await api.clock.setTime(Date.UTC(2027, 0, 2))
    const second = await createPublished(
      api,
      bilal,
      "public",
      publishableRecipe({ title: "Daal tadka" }),
    )

    await api.clock.setTime(Date.UTC(2027, 0, 3))
    const photoId = await uploadCoverPhoto(api, aisha)
    const third = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Biryani", tags: ["biryani", "sunday"], coverPhotoId: photoId }),
    )

    const page = await publicFeed(api, bilal)
    expect(only(page, [first.id, second.id, third.id])).toEqual([third.id, second.id, first.id])
    const thirdEntry = page.recipes.find((entry) => entry.recipe.id === third.id)
    expect(thirdEntry?.author.displayName).toBe("Aisha Khan")
    expect(thirdEntry?.firstPublicAt).toBe(Date.UTC(2027, 0, 3))
    expect(thirdEntry?.recipe.coverPhotoId).toBe(photoId)
    expect(thirdEntry?.recipe.tags).toEqual(["biryani", "sunday"])
  })

  it("edits, republishing and toggling Public never bump a Recipe up the Public Feed", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })

    await api.clock.setTime(Date.UTC(2027, 0, 1))
    let first = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Old soup" }),
    )

    await api.clock.setTime(Date.UTC(2027, 0, 2))
    const second = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "New curry" }),
    )

    // Edit the older Recipe
    await api.clock.setTime(Date.UTC(2027, 0, 5))
    const edited = await save(api, aisha, first, publishableRecipe({ title: "Old soup, updated" }))
    expect(edited.status).toBe(200)
    first = await edited.json<RecipeJson>()

    // Unpublish and republish it
    await api.clock.setTime(Date.UTC(2027, 0, 6))
    const unpublished = await unpublish(api, aisha, first.id)
    first = await unpublished.json<RecipeJson>()
    const republished = await publish(api, aisha, first, "public")
    first = await republished.json<RecipeJson>()

    // Toggle Public -> Private -> Public
    await api.clock.setTime(Date.UTC(2027, 0, 7))
    const priv = await publish(api, aisha, first, "private")
    first = await priv.json<RecipeJson>()
    await api.clock.setTime(Date.UTC(2027, 0, 8))
    const backPublic = await publish(api, aisha, first, "public")
    first = await backPublic.json<RecipeJson>()

    expect(first.firstPublicAt).toBe(Date.UTC(2027, 0, 1))
    const page = await publicFeed(api, aisha)
    expect(only(page, [first.id, second.id])).toEqual([second.id, first.id])
  })

  it("excludes Private, Group, Draft and Deleted Recipes, and restores Deleted Public Recipes in place", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const group = await createGroup(api, aisha, "Family")

    await api.clock.setTime(Date.UTC(2027, 0, 1))
    const pub1 = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Public 1" }),
    )
    const priv = await createPublished(
      api,
      aisha,
      "private",
      publishableRecipe({ title: "Private" }),
    )
    const grp = await createPublished(api, aisha, "group", publishableRecipe({ title: "Group" }), [
      group.id,
    ])
    const draft = await createDraft(api, aisha, publishableRecipe({ title: "Draft" }))

    await api.clock.setTime(Date.UTC(2027, 0, 2))
    const pub2 = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Public 2" }),
    )

    const all = [pub1.id, pub2.id, priv.id, grp.id, draft.id]
    await deleteRecipe(api, aisha, pub1.id)
    expect(only(await publicFeed(api, aisha), all)).toEqual([pub2.id])

    await api.clock.setTime(Date.UTC(2027, 0, 5))
    await restore(api, aisha, pub1.id)
    expect(only(await publicFeed(api, aisha), all)).toEqual([pub2.id, pub1.id])
  })

  it("requires a signed-in Member", async () => {
    const api = setup()
    const res = await api.call("/api/public-feed")
    expect(res.status).toBe(401)
  })
})

describe("Visibility narrowing", () => {
  it("narrowing Public to Group or Private takes effect at once and removes the Recipe from the Public Feed", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal Khan" })
    const chris = await api.signUpWithGoogle({ name: "Chris" })
    const group = await createGroup(api, aisha, "Khan family")
    await joined(api, bilal, group.inviteToken)

    const recipe = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Korma" }),
    )
    expect(only(await publicFeed(api, chris), [recipe.id])).toEqual([recipe.id])
    expect((await open(api, chris, recipe.id)).status).toBe(200)

    // Narrow Public -> Group
    const narrowed = await publish(api, aisha, recipe, "group", [group.id])
    expect(narrowed.status).toBe(200)
    const groupRecipe = await narrowed.json<RecipeJson>()

    expect(only(await publicFeed(api, chris), [recipe.id])).toEqual([])
    expect((await open(api, bilal, recipe.id)).status).toBe(200)
    expect((await open(api, chris, recipe.id)).status).toBe(403)

    // Narrow Group -> Private
    const privRes = await publish(api, aisha, groupRecipe, "private")
    expect(privRes.status).toBe(200)
    expect((await open(api, bilal, recipe.id)).status).toBe(404)
    expect((await open(api, chris, recipe.id)).status).toBe(404)
    expect((await open(api, aisha, recipe.id)).status).toBe(200)
  })

  it("narrowing Public to Group keeps a stranger's Like and Comment visible to Group members while hiding their Favorite from them", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal Khan" })
    const chris = await api.signUpWithGoogle({ name: "Chris" })
    const group = await createGroup(api, aisha, "Khan family")
    await joined(api, bilal, group.inviteToken)

    const recipe = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Halwa" }),
    )
    expect((await like(api, chris, recipe.id)).status).toBe(200)
    expect((await favorite(api, chris, recipe.id)).status).toBe(200)
    expect((await postComment(api, chris, recipe.id, "Tastes just like home.")).status).toBe(200)

    // Narrow Public -> Group
    const narrowed = await publish(api, aisha, recipe, "group", [group.id])
    expect(narrowed.status).toBe(200)
    const groupRecipe = await narrowed.json<RecipeJson>()

    // Group member and owner still see Chris's Like and Comment
    const bilalEng = await engagementOf(api, bilal, recipe.id)
    expect(bilalEng).toMatchObject({ likeCount: 1, commentCount: 1 })
    const bilalThread = await thread(api, bilal, recipe.id)
    expect(bilalThread.map((c) => c.text)).toEqual(["Tastes just like home."])

    // Chris loses access and no longer sees it in their Favorites
    const chrisFavs = await (
      await favorites(api, chris)
    ).json<{ recipes: ReadonlyArray<RecipeSummaryJson> }>()
    expect(chrisFavs.recipes.map((r) => r.id)).not.toContain(recipe.id)
    expect((await engagement(api, chris, recipe.id)).status).toBe(404)

    // Widening back to Public restores Chris's Favorite
    expect((await publish(api, aisha, groupRecipe, "public")).status).toBe(200)
    const restoredFavs = await (
      await favorites(api, chris)
    ).json<{ recipes: ReadonlyArray<RecipeSummaryJson> }>()
    expect(restoredFavs.recipes.map((r) => r.id)).toContain(recipe.id)
  })
})
