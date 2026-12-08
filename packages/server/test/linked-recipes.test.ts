import { env } from "cloudflare:workers"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"

import { forgetLinksTo, RecipeId, type RecipeStore } from "@recipe-dock/domain"

import { DbLive } from "../src/db/db.ts"
import { RecipeStoreD1 } from "../src/recipes/recipe-store-d1.ts"
import { setup } from "./harness.ts"
import {
  createDraft,
  createPublished,
  ingredient,
  open,
  publish,
  publishableRecipe,
  type RecipeDetailJson,
  type RecipeJson,
  failingChecks,
  save,
} from "./recipes.ts"

type Api = ReturnType<typeof setup>

/**
 * Runs a domain use case on the real RecipeStore. Purge itself arrives with
 * the Recipe lifecycle and calls `forgetLinksTo`; until then tests call it here.
 */
const runWithStore = <A>(use: Effect.Effect<A, never, RecipeStore>) =>
  Effect.runPromise(use.pipe(Effect.provide(RecipeStoreD1.pipe(Layer.provide(DbLive(env.DB))))))

/** Publishes the owner's Published Recipe again with another Visibility. */
const republish = async (api: Api, as: string, id: string, visibility: "private" | "public") => {
  const { recipe } = await detail(await open(api, as, id))
  expect((await publish(api, as, recipe, visibility)).status).toBe(200)
}

const masala = (title = "Garam masala") => publishableRecipe({ title })

/** A publishable Recipe with one Ingredient linked to `linkedRecipeId`. */
const linking = (linkedRecipeId: string, title = "Chicken karahi") =>
  publishableRecipe({
    title,
    ingredients: [ingredient("chicken"), ingredient("garam masala", { linkedRecipeId })],
  })

const detail = async (res: Response) => {
  expect(res.status).toBe(200)
  return res.json<RecipeDetailJson>()
}

describe("Linked Recipe access", () => {
  it("a viewer who can see the Linked Recipe gets full access", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal Ahmed" })
    const garamMasala = await createPublished(api, aisha, "public", masala())
    const karahi = await createPublished(api, aisha, "public", linking(garamMasala.id))

    const read = await detail(await open(api, bilal, karahi.id))

    expect(read.recipe.ingredients[1]?.linkedRecipeId).toBe(garamMasala.id)
    expect(read.linkedRecipes).toEqual([
      { id: garamMasala.id, access: "full", title: "Garam masala" },
    ])
  })

  it("the owner's own Published Recipe not shared with the viewer stays a link that says so", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal Ahmed" })
    const garamMasala = await createPublished(api, aisha, "private", masala())
    const karahi = await createPublished(api, aisha, "public", linking(garamMasala.id))

    const read = await detail(await open(api, bilal, karahi.id))

    expect(read.recipe.ingredients[1]?.linkedRecipeId).toBe(garamMasala.id)
    expect(read.linkedRecipes).toEqual([{ id: garamMasala.id, access: "notShared", title: null }])
    expect((await open(api, bilal, garamMasala.id)).status).toBe(404)
  })

  it("someone else's Recipe the viewer can't see becomes a plain Ingredient", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal Ahmed" })
    const chen = await api.signUpWithGoogle({ name: "Chen Li" })
    const chensMasala = await createPublished(api, chen, "public", masala())
    const karahi = await createPublished(api, aisha, "public", linking(chensMasala.id))
    await republish(api, chen, chensMasala.id, "private")

    const read = await detail(await open(api, bilal, karahi.id))

    expect(read.recipe.ingredients[1]).toMatchObject({ name: "garam masala", linkedRecipeId: null })
    expect(read.linkedRecipes).toEqual([])
  })

  it("someone else's Recipe the viewer can see is a full link", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal Ahmed" })
    const chen = await api.signUpWithGoogle({ name: "Chen Li" })
    const chensMasala = await createPublished(api, chen, "public", masala("Chen's masala"))
    const karahi = await createPublished(api, aisha, "public", linking(chensMasala.id))

    const read = await detail(await open(api, bilal, karahi.id))

    expect(read.linkedRecipes).toEqual([
      { id: chensMasala.id, access: "full", title: "Chen's masala" },
    ])
  })

  it("the owner's Draft becomes a plain Ingredient for others, and the link returns on publish", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal Ahmed" })
    const draft = await createDraft(api, aisha, masala())
    const karahi = await createPublished(api, aisha, "public", linking(draft.id))

    const before = await detail(await open(api, bilal, karahi.id))
    expect(before.recipe.ingredients[1]?.linkedRecipeId).toBeNull()
    expect(before.linkedRecipes).toEqual([])

    expect((await publish(api, aisha, draft, "public")).status).toBe(200)

    const after = await detail(await open(api, bilal, karahi.id))
    expect(after.recipe.ingredients[1]?.linkedRecipeId).toBe(draft.id)
    expect(after.linkedRecipes).toEqual([{ id: draft.id, access: "full", title: "Garam masala" }])
  })

  it("the owner keeps every link they made and opens their own Drafts", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const chen = await api.signUpWithGoogle({ name: "Chen Li" })
    const draft = await createDraft(api, aisha, masala())
    const chensMasala = await createPublished(api, chen, "public", masala("Chen's masala"))
    const karahi = await createDraft(
      api,
      aisha,
      publishableRecipe({
        ingredients: [
          ingredient("garam masala", { linkedRecipeId: draft.id }),
          ingredient("chaat masala", { linkedRecipeId: chensMasala.id }),
        ],
      }),
    )
    await republish(api, chen, chensMasala.id, "private")

    const read = await detail(await open(api, aisha, karahi.id))

    expect(read.recipe.ingredients.map(({ linkedRecipeId }) => linkedRecipeId)).toEqual([
      draft.id,
      chensMasala.id,
    ])
    expect(read.linkedRecipes).toEqual([{ id: draft.id, access: "full", title: "Garam masala" }])
  })

  it("a purged Linked Recipe becomes a plain Ingredient", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal Ahmed" })
    const garamMasala = await createPublished(api, aisha, "public", masala())
    const karahi = await createPublished(api, aisha, "public", linking(garamMasala.id))
    await env.DB.prepare("DELETE FROM recipe WHERE id = ?").bind(garamMasala.id).run()

    const read = await detail(await open(api, bilal, karahi.id))

    expect(read.recipe.ingredients[1]?.linkedRecipeId).toBeNull()
    expect(read.linkedRecipes).toEqual([])
  })

  it("purging a Linked Recipe turns its links into plain Ingredients for good, even for the owner", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const chen = await api.signUpWithGoogle({ name: "Chen Li" })
    const garamMasala = await createPublished(api, aisha, "public", masala())
    const karahi = await createPublished(api, aisha, "public", linking(garamMasala.id))
    const chensKarahi = await createDraft(api, chen, linking(garamMasala.id, "Chen's karahi"))
    await env.DB.prepare("DELETE FROM recipe WHERE id = ?").bind(garamMasala.id).run()

    await runWithStore(forgetLinksTo(RecipeId.make(garamMasala.id)))

    const reads = await Promise.all([
      open(api, aisha, karahi.id).then(detail),
      open(api, chen, chensKarahi.id).then(detail),
    ])

    expect(
      reads.map(({ recipe }) => ({
        links: recipe.ingredients.map(({ linkedRecipeId }) => linkedRecipeId),
        name: recipe.ingredients[1]?.name,
        updatedAt: recipe.updatedAt,
      })),
    ).toEqual([
      { links: [null, null], name: "garam masala", updatedAt: karahi.updatedAt },
      { links: [null, null], name: "garam masala", updatedAt: chensKarahi.updatedAt },
    ])
  })

  it("a link to a Recipe that never existed becomes a plain Ingredient", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal Ahmed" })
    const karahi = await createPublished(api, aisha, "public", linking(crypto.randomUUID()))

    const read = await detail(await open(api, bilal, karahi.id))

    expect(read.recipe.ingredients[1]?.linkedRecipeId).toBeNull()
    expect(read.linkedRecipes).toEqual([])
  })
})

const saved = async (res: Response) => {
  expect(res.status).toBe(200)
  return res.json<RecipeJson>()
}

describe("Publish Check 6: no Linked Recipe cycle", () => {
  it("a Recipe can't link to itself", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha, masala())
    const selfLinked = await saved(await save(api, aisha, draft, linking(draft.id)))

    const res = await publish(api, aisha, selfLinked)

    expect(res.status).toBe(422)
    expect(await failingChecks(res)).toEqual(["links"])
  })

  it("publishing is blocked when links lead back to the Recipe", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const pizza = await createDraft(api, aisha, masala("Pizza"))
    const sauce = await createDraft(api, aisha, linking(pizza.id, "Sauce"))
    const dough = await createDraft(api, aisha, linking(sauce.id, "Dough"))
    const pizzaLinked = await saved(await save(api, aisha, pizza, linking(dough.id, "Pizza")))

    const res = await publish(api, aisha, pizzaLinked)

    expect(res.status).toBe(422)
    expect(await failingChecks(res)).toEqual(["links"])
  })

  it("publishing is blocked when a cycle lies further along the links", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const sauce = await createDraft(api, aisha, masala("Sauce"))
    const dough = await createDraft(api, aisha, linking(sauce.id, "Dough"))
    await saved(await save(api, aisha, sauce, linking(dough.id, "Sauce")))
    const pizza = await createDraft(api, aisha, linking(dough.id, "Pizza"))

    const res = await publish(api, aisha, pizza)

    expect(await failingChecks(res)).toEqual(["links"])
  })

  it("a cycle through another Member's Recipe blocks publishing too", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const chen = await api.signUpWithGoogle({ name: "Chen Li" })
    const pizza = await createPublished(api, aisha, "public", masala("Pizza"))
    const chensDough = await createPublished(api, chen, "public", linking(pizza.id, "Dough"))

    const res = await save(api, aisha, pizza, linking(chensDough.id, "Pizza"))

    expect(res.status).toBe(422)
    expect(await failingChecks(res)).toEqual(["links"])
  })

  it("saving a Published Recipe that would close a cycle is refused", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const garamMasala = await createPublished(api, aisha, "public", masala())
    const karahi = await createPublished(api, aisha, "public", linking(garamMasala.id))

    const res = await save(api, aisha, garamMasala, linking(karahi.id, "Garam masala"))

    expect(res.status).toBe(422)
    expect(await failingChecks(res)).toEqual(["links"])
    const after = await detail(await open(api, aisha, garamMasala.id))
    expect(after.recipe.version).toBe(garamMasala.version)
  })

  it("links nest to any depth, and several Ingredients may share a Linked Recipe", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const salt = await createPublished(api, aisha, "public", masala("Smoked salt"))
    const masalaRecipe = await createPublished(api, aisha, "public", linking(salt.id, "Masala"))
    const paste = await createPublished(api, aisha, "public", linking(masalaRecipe.id, "Paste"))
    const karahi = await createDraft(
      api,
      aisha,
      publishableRecipe({
        ingredients: [
          ingredient("paste", { linkedRecipeId: paste.id }),
          ingredient("masala", { linkedRecipeId: masalaRecipe.id }),
          ingredient("more masala", { linkedRecipeId: masalaRecipe.id }),
          ingredient("salt", { linkedRecipeId: salt.id }),
        ],
      }),
    )

    expect((await publish(api, aisha, karahi, "public")).status).toBe(200)
  })
})

interface PageJson {
  readonly recipes: ReadonlyArray<{ readonly id: string; readonly title: string }>
  readonly nextCursor: string | null
}

const linkable = async (api: Api, as: string, query = "") => {
  const res = await api.call(`/api/me/linkable-recipes${query}`, { as })
  expect(res.status).toBe(200)
  return res.json<PageJson>()
}

describe("Link a recipe", () => {
  it("offers every Recipe the Member can see, newest first", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const chen = await api.signUpWithGoogle({ name: "Chen Li" })
    await api.clock.setTime(Date.UTC(2027, 0, 1))
    const ownDraft = await createDraft(api, aisha, masala("Pizza dough"))
    await api.clock.adjust("1 minute")
    const ownPrivate = await createPublished(api, aisha, "private", masala("Garam masala"))
    await api.clock.adjust("1 minute")
    const chensPublic = await createPublished(api, chen, "public", masala("Chen's chilli oil"))
    await api.clock.adjust("1 minute")
    const chensPrivate = await createPublished(api, chen, "private", masala("Chen's secret"))
    const chensDraft = await createDraft(api, chen, masala("Chen's draft"))
    const mine = new Set([
      ownDraft.id,
      ownPrivate.id,
      chensPublic.id,
      chensPrivate.id,
      chensDraft.id,
    ])

    const page = await linkable(api, aisha)

    // Other tests' Public Recipes share this database, so look only at this test's.
    expect(page.recipes.map(({ id }) => id).filter((id) => mine.has(id))).toEqual([
      chensPublic.id,
      ownPrivate.id,
      ownDraft.id,
    ])
  })

  it("narrows by title, in any case, matching what was typed literally", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const word = `masala${crypto.randomUUID().slice(0, 8)}`
    const garamMasala = await createDraft(api, aisha, masala(`Garam ${word} 100%`))
    await createDraft(api, aisha, masala(`Garam ${word} 1000`))

    const page = await linkable(
      api,
      aisha,
      `?q=${encodeURIComponent(` ${word.toUpperCase()} 100% `)}`,
    )

    expect(page.recipes.map(({ id }) => id)).toEqual([garamMasala.id])
  })
})

const linksToShare = async (api: Api, as: string, id: string) => {
  const res = await api.call(`/api/recipes/${id}/links-to-share`, { as })
  expect(res.status).toBe(200)
  return res.json<ReadonlyArray<{ readonly id: string; readonly title: string }>>()
}

describe("Share it too?", () => {
  it("lists the owner's own Linked Recipes that don't reach the Recipe's audience", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const chen = await api.signUpWithGoogle({ name: "Chen Li" })
    const privateMasala = await createPublished(api, aisha, "private", masala("Garam masala"))
    const draftDough = await createDraft(api, aisha, masala("Dough"))
    const publicOil = await createPublished(api, aisha, "public", masala("Chilli oil"))
    const chensSecret = await createPublished(api, chen, "private", masala("Chen's secret"))
    const karahi = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({
        ingredients: [
          ingredient("garam masala", { linkedRecipeId: privateMasala.id }),
          ingredient("dough", { linkedRecipeId: draftDough.id }),
          ingredient("more dough", { linkedRecipeId: draftDough.id }),
          ingredient("chilli oil", { linkedRecipeId: publicOil.id }),
          ingredient("secret", { linkedRecipeId: chensSecret.id }),
        ],
      }),
    )

    const links = await linksToShare(api, aisha, karahi.id)

    expect(links.map(({ id, title }) => ({ id, title }))).toEqual([
      { id: privateMasala.id, title: "Garam masala" },
      { id: draftDough.id, title: "Dough" },
    ])
  })

  it("a Private Recipe reaches only its owner, who sees every link", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draftDough = await createDraft(api, aisha, masala("Dough"))
    const pizza = await createPublished(api, aisha, "private", linking(draftDough.id, "Pizza"))

    expect(await linksToShare(api, aisha, pizza.id)).toEqual([])
  })

  it("only the owner is asked", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal Ahmed" })
    const pizza = await createPublished(api, aisha, "public", masala("Pizza"))

    const res = await api.call(`/api/recipes/${pizza.id}/links-to-share`, { as: bilal })

    expect(res.status).toBe(404)
  })
})
