import { env } from "cloudflare:workers"
import { describe, expect, it } from "vitest"

import { recipePhotoPrefix } from "../src/photos/photo-store-r2.ts"
import { setup } from "./harness.ts"
import {
  createDraft,
  createPublished,
  deleteForever,
  deleteRecipe,
  myRecipes,
  recentlyDeleted,
  restore,
  open,
  publish,
  publishableRecipe,
  type RecipeDetailJson,
  type RecipeJson,
  save,
  unpublish,
} from "./recipes.ts"

describe("Unpublishing", () => {
  it("turns a Published Recipe back into a Draft that only its owner sees", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const recipe = await createPublished(api, aisha, "public")

    const res = await unpublish(api, aisha, recipe.id)

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ state: "draft", version: recipe.version + 1 })
    expect((await open(api, bilal, recipe.id)).status).toBe(404)
    expect((await open(api, aisha, recipe.id)).status).toBe(200)
  })

  it("only the owner can unpublish", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const recipe = await createPublished(api, aisha, "public")

    expect((await unpublish(api, bilal, recipe.id)).status).toBe(404)
    expect((await open(api, bilal, recipe.id)).status).toBe(200)
  })

  it("republishing preselects the old Visibility and keeps the Public Feed position", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    await api.clock.setTime(Date.UTC(2027, 0, 1))
    const recipe = await createPublished(api, aisha, "public")
    await createPublished(api, aisha, "private")
    const unpublished = await (await unpublish(api, aisha, recipe.id)).json<RecipeJson>()
    await api.clock.adjust("3 days")

    const detail = await (await open(api, aisha, recipe.id)).json<RecipeDetailJson>()
    expect(detail.suggestedVisibility).toBe("public")
    const republished = await (await publish(api, aisha, unpublished, "public")).json<RecipeJson>()

    expect(republished).toMatchObject({
      state: "published",
      visibility: "public",
      firstPublishedAt: Date.UTC(2027, 0, 1),
      firstPublicAt: Date.UTC(2027, 0, 1),
    })
  })
})

describe("Deleting", () => {
  it("hides a Published Recipe from everyone and moves it to Recently deleted for 30 days", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    await api.clock.setTime(Date.UTC(2027, 0, 1))
    const recipe = await createPublished(api, aisha, "public")

    const res = await deleteRecipe(api, aisha, recipe.id)

    expect(res.status).toBe(200)
    expect((await open(api, bilal, recipe.id)).status).toBe(404)
    expect((await open(api, aisha, recipe.id)).status).toBe(404)
    expect((await myRecipes(api, aisha)).map(({ id }) => id)).toEqual([])
    expect(await recentlyDeleted(api, aisha)).toEqual([
      expect.objectContaining({
        id: recipe.id,
        title: recipe.title,
        deletedAt: Date.UTC(2027, 0, 1),
        purgeAt: Date.UTC(2027, 0, 31),
      }),
    ])
  })

  it("deletes a Draft the same way", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha)

    expect((await deleteRecipe(api, aisha, draft.id)).status).toBe(200)
    expect((await recentlyDeleted(api, aisha)).map(({ id }) => id)).toEqual([draft.id])
  })

  it("only the owner can delete", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const recipe = await createPublished(api, aisha, "public")

    expect((await deleteRecipe(api, bilal, recipe.id)).status).toBe(404)
    expect((await open(api, bilal, recipe.id)).status).toBe(200)
  })

  it("a Deleted Recipe can't be edited, published or unpublished", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const recipe = await createPublished(api, aisha, "public")
    const deleted = await (await deleteRecipe(api, aisha, recipe.id)).json<RecipeJson>()

    expect((await save(api, aisha, deleted, publishableRecipe())).status).toBe(404)
    expect((await publish(api, aisha, deleted, "public")).status).toBe(404)
    expect((await unpublish(api, aisha, recipe.id)).status).toBe(404)
  })
})

describe("Restoring", () => {
  it("brings a Published Recipe back exactly as it was, for everyone", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    await api.clock.setTime(Date.UTC(2027, 0, 1))
    const recipe = await createPublished(api, aisha, "public")
    await deleteRecipe(api, aisha, recipe.id)
    await api.clock.adjust("29 days")

    const res = await restore(api, aisha, recipe.id)

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      state: "published",
      visibility: "public",
      deletedAt: null,
      updatedAt: recipe.updatedAt,
      firstPublicAt: recipe.firstPublicAt,
    })
    expect((await open(api, bilal, recipe.id)).status).toBe(200)
    expect(await recentlyDeleted(api, aisha)).toEqual([])
    expect((await myRecipes(api, aisha)).map(({ id }) => id)).toEqual([recipe.id])
  })

  it("a Draft comes back a Draft", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha)
    await deleteRecipe(api, aisha, draft.id)

    expect(await (await restore(api, aisha, draft.id)).json()).toMatchObject({
      state: "draft",
      deletedAt: null,
    })
  })

  it("only the owner can restore", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const recipe = await createPublished(api, aisha, "public")
    await deleteRecipe(api, aisha, recipe.id)

    expect((await restore(api, bilal, recipe.id)).status).toBe(404)
    expect((await open(api, bilal, recipe.id)).status).toBe(404)
  })

  it("restoring twice, as a double-tapped Undo does, is harmless", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const recipe = await createPublished(api, aisha, "public")
    await deleteRecipe(api, aisha, recipe.id)
    await restore(api, aisha, recipe.id)

    const again = await restore(api, aisha, recipe.id)

    expect(again.status).toBe(200)
    expect(await again.json()).toMatchObject({ state: "published", deletedAt: null })
  })
})

/**
 * Puts a photo object where a Recipe's photos live. Stands in for the Cover
 * Photo upload until that flow exists.
 */
const putPhoto = async (recipeId: string, name: string) => {
  const key = `${recipePhotoPrefix(recipeId)}${name}`
  await env.PHOTOS.put(key, new Uint8Array([0xff, 0xd8, 0xff]))
  return key
}

const photoExists = async (key: string) => (await env.PHOTOS.head(key)) !== null

describe("Purging after 30 days", () => {
  it("the daily cleanup erases a Deleted Recipe with its photos once 30 days have passed", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    await api.clock.setTime(Date.UTC(2027, 0, 1))
    const recipe = await createPublished(api, aisha, "public")
    const cover = await putPhoto(recipe.id, "cover-1600.jpg")
    await deleteRecipe(api, aisha, recipe.id)

    await api.clock.adjust("29 days")
    await api.runDailyCleanup()
    expect((await recentlyDeleted(api, aisha)).map(({ id }) => id)).toEqual([recipe.id])
    expect(await photoExists(cover)).toBe(true)

    await api.clock.adjust("1 day")
    await api.runDailyCleanup()
    expect(await recentlyDeleted(api, aisha)).toEqual([])
    expect((await restore(api, aisha, recipe.id)).status).toBe(404)
    expect(await photoExists(cover)).toBe(false)
  })

  it("never touches Recipes that aren't deleted, or their photos", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    await api.clock.setTime(Date.UTC(2027, 0, 1))
    const kept = await createPublished(api, aisha, "public")
    const keptCover = await putPhoto(kept.id, "cover-1600.jpg")
    const restored = await createDraft(api, aisha)
    await deleteRecipe(api, aisha, restored.id)
    await restore(api, aisha, restored.id)

    await api.clock.adjust("90 days")
    await api.runDailyCleanup()

    expect((await myRecipes(api, aisha)).map(({ id }) => id).toSorted()).toEqual(
      [kept.id, restored.id].toSorted(),
    )
    expect(await photoExists(keptCover)).toBe(true)
  })
})

describe("Deleting forever", () => {
  it("erases a Deleted Recipe and its photos at once", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const recipe = await createPublished(api, aisha, "public")
    const cover = await putPhoto(recipe.id, "cover-400.jpg")
    await deleteRecipe(api, aisha, recipe.id)

    const res = await deleteForever(api, aisha, recipe.id)

    expect(res.status).toBe(204)
    expect(await recentlyDeleted(api, aisha)).toEqual([])
    expect((await restore(api, aisha, recipe.id)).status).toBe(404)
    expect(await photoExists(cover)).toBe(false)
  })

  it("only works on a Recipe in Recently deleted", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const recipe = await createPublished(api, aisha, "public")

    expect((await deleteForever(api, aisha, recipe.id)).status).toBe(404)
    expect((await open(api, aisha, recipe.id)).status).toBe(200)
  })

  it("only the owner can delete forever", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const recipe = await createPublished(api, aisha, "public")
    await deleteRecipe(api, aisha, recipe.id)

    expect((await deleteForever(api, bilal, recipe.id)).status).toBe(404)
    expect((await recentlyDeleted(api, aisha)).map(({ id }) => id)).toEqual([recipe.id])
  })
})

describe("Editing a Published Recipe quietly", () => {
  it("moves its last-updated time but never its Public Feed position", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    await api.clock.setTime(Date.UTC(2027, 0, 1))
    const recipe = await createPublished(api, aisha, "public")
    await api.clock.adjust("2 days")

    const edited = await (
      await save(api, aisha, recipe, publishableRecipe({ title: "Karahi, Nani's way" }))
    ).json<RecipeJson>()

    expect(edited).toMatchObject({
      firstPublishedAt: Date.UTC(2027, 0, 1),
      firstPublicAt: Date.UTC(2027, 0, 1),
      updatedAt: Date.UTC(2027, 0, 3),
    })
  })
})
