import { describe, expect, it } from "vitest"

import { createGroup, groupRecipeIds, joined, post } from "./groups.ts"
import { setup } from "./harness.ts"
import {
  createDraft,
  createPublished,
  deleteRecipe,
  ingredient,
  open,
  publish,
  publishableRecipe,
  type RecipeDetailJson,
  type RecipeJson,
  restore,
} from "./recipes.ts"

type Api = ReturnType<typeof setup>

/** Aisha's Group that Bilal joined, and Chris who is in neither. */
const family = async (api: Api) => {
  const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
  const bilal = await api.signUpWithGoogle({ name: "Bilal Khan" })
  const chris = await api.signUpWithGoogle({ name: "Chris" })
  const group = await createGroup(api, aisha, "Khan family")
  await joined(api, bilal, group.inviteToken)
  return { aisha, bilal, chris, group }
}

const recipeOf = async (api: Api, as: string, id: string) =>
  (await (await open(api, as, id)).json<RecipeDetailJson>()).recipe

describe("Group Visibility", () => {
  it("a Group Recipe is seen in full by members of its Groups", async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)

    const recipe = await createPublished(api, aisha, "group", publishableRecipe(), [group.id])

    expect(recipe).toMatchObject({ visibility: "group", groupIds: [group.id] })
    const res = await open(api, bilal, recipe.id)
    expect(res.status).toBe(200)
    expect((await res.json<RecipeDetailJson>()).recipe.title).toBe("Chicken karahi")
  })

  it('a signed-in non-member is told "You don\'t have access to this Recipe"', async () => {
    const api = setup()
    const { aisha, chris, group } = await family(api)
    const recipe = await createPublished(api, aisha, "group", publishableRecipe(), [group.id])

    const res = await open(api, chris, recipe.id)

    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ _tag: "NoAccessToRecipe" })
  })

  it("a Private Recipe stays not available to Group members", async () => {
    const api = setup()
    const { aisha, bilal } = await family(api)
    const recipe = await createPublished(api, aisha, "private")

    expect((await open(api, bilal, recipe.id)).status).toBe(404)
  })

  it("a Recipe can be shared to several Groups", async () => {
    const api = setup()
    const { aisha, group } = await family(api)
    const friends = await createGroup(api, aisha, "Friends")
    const dana = await api.signUpWithGoogle({ name: "Dana" })
    await joined(api, dana, friends.inviteToken)

    const recipe = await createPublished(api, aisha, "group", publishableRecipe(), [
      group.id,
      friends.id,
    ])

    expect((await open(api, dana, recipe.id)).status).toBe(200)
    expect(await groupRecipeIds(api, dana, friends.id)).toEqual([recipe.id])
  })

  it("Group Visibility needs at least one Group, and a Private Recipe is shared to none", async () => {
    const api = setup()
    const { aisha, group } = await family(api)
    const draft = await createDraft(api, aisha, publishableRecipe())

    expect((await publish(api, aisha, draft, "group", [])).status).toBe(400)
    expect((await publish(api, aisha, draft, "group")).status).toBe(400)
    expect((await publish(api, aisha, draft, "private", [group.id])).status).toBe(400)
  })

  it("an owner can only share to Groups they are in", async () => {
    const api = setup()
    const { group, chris } = await family(api)
    const draft = await createDraft(api, chris, publishableRecipe())

    const res = await publish(api, chris, draft, "group", [group.id])

    expect(res.status).toBe(422)
  })

  it("a Public Recipe can also be shared to Groups, to appear on their Group Pages", async () => {
    const api = setup()
    const { aisha, bilal, chris, group } = await family(api)

    const recipe = await createPublished(api, aisha, "public", publishableRecipe(), [group.id])

    expect(await groupRecipeIds(api, bilal, group.id)).toEqual([recipe.id])
    expect((await open(api, chris, recipe.id)).status).toBe(200)
  })

  it("only the owner changes a Recipe's Visibility or Groups", async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)
    const recipe = await createPublished(api, aisha, "group", publishableRecipe(), [group.id])

    const res = await publish(api, bilal, recipe, "public", [group.id])

    expect(res.status).toBe(404)
    expect(await recipeOf(api, aisha, recipe.id)).toMatchObject({ visibility: "group" })
  })

  it("publishing preselects the owner's last-used Visibility and Groups", async () => {
    const api = setup()
    const { aisha, group } = await family(api)
    await createPublished(api, aisha, "group", publishableRecipe(), [group.id])
    const draft = await createDraft(api, aisha, publishableRecipe())

    const detail = await (await open(api, aisha, draft.id)).json<RecipeDetailJson>()

    expect(detail).toMatchObject({
      suggestedVisibility: "group",
      suggestedGroupIds: [group.id],
    })
  })

  it("a last-used Group the owner has since left isn't preselected", async () => {
    const api = setup()
    const { bilal, group } = await family(api)
    await createPublished(api, bilal, "group", publishableRecipe(), [group.id])
    await post(api, bilal, `/api/groups/${group.id}/leave`)
    const draft = await createDraft(api, bilal, publishableRecipe())

    const detail = await (await open(api, bilal, draft.id)).json<RecipeDetailJson>()

    expect(detail).toMatchObject({ suggestedVisibility: "private", suggestedGroupIds: [] })
  })
})

describe("Group Pages", () => {
  it("list every Published Recipe shared there, newest shared first", async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)
    const first = await createPublished(api, aisha, "group", publishableRecipe(), [group.id])
    await api.clock.adjust("1 minute")
    const second = await createPublished(api, bilal, "group", publishableRecipe(), [group.id])
    await api.clock.adjust("1 minute")
    await createDraft(api, aisha, publishableRecipe())
    await createPublished(api, aisha, "private")

    expect(await groupRecipeIds(api, aisha, group.id)).toEqual([second.id, first.id])
  })

  it("show who wrote each Recipe", async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)
    await createPublished(api, bilal, "group", publishableRecipe(), [group.id])

    const res = await api.call(`/api/groups/${group.id}/recipes`, { as: aisha })

    expect(await res.json()).toMatchObject({
      recipes: [{ author: { id: bilal, displayName: "Bilal Khan" } }],
      nextCursor: null,
    })
  })

  it("editing a Recipe keeps its place on the Group Page", async () => {
    const api = setup()
    const { aisha, group } = await family(api)
    const first = await createPublished(api, aisha, "group", publishableRecipe(), [group.id])
    await api.clock.adjust("1 minute")
    const second = await createPublished(api, aisha, "group", publishableRecipe(), [group.id])
    await api.clock.adjust("1 minute")

    await publish(api, aisha, first, "public", [group.id])

    expect(await groupRecipeIds(api, aisha, group.id)).toEqual([second.id, first.id])
  })
})

/** Bilal's Recipe shared to the family Group. */
const sharedByBilal = async (api: Api) => {
  const people = await family(api)
  const recipe = await createPublished(api, people.bilal, "group", publishableRecipe(), [
    people.group.id,
  ])
  return { ...people, recipe }
}

describe("Taking Recipes out of a Group", () => {
  it("a member who leaves takes their Recipes out; one with no Group left becomes Private", async () => {
    const api = setup()
    const { aisha, bilal, group, recipe } = await sharedByBilal(api)

    await post(api, bilal, `/api/groups/${group.id}/leave`)

    expect(await groupRecipeIds(api, aisha, group.id)).toEqual([])
    expect((await open(api, aisha, recipe.id)).status).toBe(404)
    expect(await recipeOf(api, bilal, recipe.id)).toMatchObject({
      state: "published",
      visibility: "private",
      groupIds: [],
    })
  })

  it("a removed member's Recipes leave with them", async () => {
    const api = setup()
    const { aisha, bilal, group, recipe } = await sharedByBilal(api)

    await post(api, aisha, `/api/groups/${group.id}/members/${bilal}/remove`, {
      resetInvite: true,
    })

    expect(await groupRecipeIds(api, aisha, group.id)).toEqual([])
    expect(await recipeOf(api, bilal, recipe.id)).toMatchObject({ visibility: "private" })
  })

  it("a Recipe still shared to another Group stays a Group Recipe there", async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)
    const cooks = await createGroup(api, bilal, "Cooks")
    const recipe = await createPublished(api, bilal, "group", publishableRecipe(), [
      group.id,
      cooks.id,
    ])

    await post(api, bilal, `/api/groups/${group.id}/leave`)

    expect(await recipeOf(api, bilal, recipe.id)).toMatchObject({
      visibility: "group",
      groupIds: [cooks.id],
    })
    expect((await open(api, aisha, recipe.id)).status).toBe(403)
  })

  it("a Public Recipe stays Public when its Groups go away", async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)
    const recipe = await createPublished(api, bilal, "public", publishableRecipe(), [group.id])

    await post(api, bilal, `/api/groups/${group.id}/leave`)

    expect(await recipeOf(api, aisha, recipe.id)).toMatchObject({
      visibility: "public",
      groupIds: [],
    })
  })

  it("the Group Admin can remove any Recipe from the Group; a plain member can't", async () => {
    const api = setup()
    const { aisha, bilal, group, recipe } = await sharedByBilal(api)
    const mine = await createPublished(api, aisha, "group", publishableRecipe(), [group.id])
    const remove = (as: string, id: string) =>
      post(api, as, `/api/groups/${group.id}/recipes/${id}/remove`)

    expect((await remove(bilal, mine.id)).status).toBe(403)
    expect((await remove(aisha, recipe.id)).status).toBe(204)

    expect(await groupRecipeIds(api, bilal, group.id)).toEqual([mine.id])
    expect(await recipeOf(api, bilal, recipe.id)).toMatchObject({
      state: "published",
      visibility: "private",
    })
  })

  it("deleting the Group turns its Group Recipes Private", async () => {
    const api = setup()
    const { aisha, bilal, group, recipe } = await sharedByBilal(api)

    await post(api, aisha, `/api/groups/${group.id}/delete`, { name: "Khan family" })

    expect(await recipeOf(api, bilal, recipe.id)).toMatchObject({
      state: "published",
      visibility: "private",
      groupIds: [],
    })
  })

  it("the last member leaving deletes the Group and frees its Recipes", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const group = await createGroup(api, aisha)
    const recipe: RecipeJson = await createPublished(api, aisha, "group", publishableRecipe(), [
      group.id,
    ])

    await post(api, aisha, `/api/groups/${group.id}/leave`)

    expect(await recipeOf(api, aisha, recipe.id)).toMatchObject({ visibility: "private" })
  })

  it("the owner's open editor sees the change as a newer version", async () => {
    const api = setup()
    const { aisha, bilal, group, recipe } = await sharedByBilal(api)

    await post(api, aisha, `/api/groups/${group.id}/recipes/${recipe.id}/remove`)

    expect((await publish(api, bilal, recipe, "group", [group.id])).status).toBe(409)
  })
})

describe("Group Visibility with lifecycle and Linked Recipes", () => {
  it("a Deleted Recipe leaves the Group Page and returns when restored", async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)
    const recipe = await createPublished(api, aisha, "group", publishableRecipe(), [group.id])

    expect(await groupRecipeIds(api, bilal, group.id)).toEqual([recipe.id])

    expect((await deleteRecipe(api, aisha, recipe.id)).status).toBe(200)
    expect(await groupRecipeIds(api, bilal, group.id)).toEqual([])
    expect((await open(api, bilal, recipe.id)).status).toBe(404)

    expect((await restore(api, aisha, recipe.id)).status).toBe(200)
    expect(await groupRecipeIds(api, bilal, group.id)).toEqual([recipe.id])
    expect((await open(api, bilal, recipe.id)).status).toBe(200)
  })

  it("Group members see Group-visible Linked Recipes in linkable search and on the outer Recipe", async () => {
    const api = setup()
    const { aisha, bilal, chris, group } = await family(api)
    const chutney = await createPublished(
      api,
      aisha,
      "group",
      publishableRecipe({ title: "Mint chutney" }),
      [group.id],
    )
    const outer = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({
        title: "Samosas",
        ingredients: [ingredient("Mint chutney", { linkedRecipeId: chutney.id })],
      }),
    )

    const bilalLinkable = await (
      await api.call("/api/me/linkable-recipes?q=Mint", { as: bilal })
    ).json<{ recipes: ReadonlyArray<{ id: string }> }>()
    expect(bilalLinkable.recipes.map((r) => r.id)).toEqual([chutney.id])

    const chrisLinkable = await (
      await api.call("/api/me/linkable-recipes?q=Mint", { as: chris })
    ).json<{ recipes: ReadonlyArray<{ id: string }> }>()
    expect(chrisLinkable.recipes).toEqual([])

    const bilalView = await (await open(api, bilal, outer.id)).json<RecipeDetailJson>()
    expect(bilalView.linkedRecipes).toEqual([
      { id: chutney.id, access: "full", title: "Mint chutney" },
    ])

    const chrisView = await (await open(api, chris, outer.id)).json<RecipeDetailJson>()
    expect(chrisView.linkedRecipes).toEqual([{ id: chutney.id, access: "notShared", title: null }])
  })

  it("links-to-share asks only for own Linked Recipes that don't reach all of the outer Recipe's Groups", async () => {
    const api = setup()
    const { aisha, group: familyGroup } = await family(api)
    const cooksGroup = await createGroup(api, aisha, "Cooks")
    const bothGroups = await createPublished(
      api,
      aisha,
      "group",
      publishableRecipe({ title: "Both" }),
      [familyGroup.id, cooksGroup.id],
    )
    const oneGroup = await createPublished(
      api,
      aisha,
      "group",
      publishableRecipe({ title: "One" }),
      [familyGroup.id],
    )
    const publicLink = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Public" }),
    )
    const privateLink = await createPublished(
      api,
      aisha,
      "private",
      publishableRecipe({ title: "Private" }),
    )
    const outer = await createPublished(
      api,
      aisha,
      "group",
      publishableRecipe({
        title: "Feast",
        ingredients: [
          ingredient("Both", { linkedRecipeId: bothGroups.id }),
          ingredient("One", { linkedRecipeId: oneGroup.id }),
          ingredient("Public", { linkedRecipeId: publicLink.id }),
          ingredient("Private", { linkedRecipeId: privateLink.id }),
        ],
      }),
      [familyGroup.id, cooksGroup.id],
    )

    const toShare = await (
      await api.call(`/api/recipes/${outer.id}/links-to-share`, { as: aisha })
    ).json<ReadonlyArray<RecipeJson>>()
    expect(toShare.map((r) => r.id)).toEqual([oneGroup.id, privateLink.id])
  })
})
