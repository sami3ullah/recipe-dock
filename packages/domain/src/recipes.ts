/**
 * Recipe use cases: writing a Draft, saving, publishing and reading. They
 * decide access, Publish Checks and state changes; the RecipeStore only
 * persists. Time comes from the Clock port.
 */
import { Effect, Option } from "effect"
import * as Schema from "effect/Schema"

import type { MemberId } from "./member.ts"
import { MemberProfile } from "./member.ts"
import { MemberStore, now, PhotoStore, RecipeStore } from "./ports.ts"
import { failingChecks, publishCheckNames, publishChecks } from "./publish-checks.ts"
import type { RecipeContent } from "./recipe.ts"
import { Recipe, RecipeId, Visibility } from "./recipe.ts"
import { purgeAtOf, purgeDueBefore } from "./recently-deleted.ts"
import { recipeAccess } from "./recipe-access.ts"

export const PublishCheckResult = Schema.Struct({
  check: Schema.Literals(publishCheckNames),
  passed: Schema.Boolean,
})

/** Every Publish Check with its result, in order. */
export const Checklist = Schema.Array(PublishCheckResult)

/**
 * The one answer for a Recipe the Member may not see or change, whether it
 * is someone's Draft, Private, or doesn't exist. It never says which.
 */
export class RecipeNotAvailable extends Schema.TaggedError<RecipeNotAvailable>()(
  "RecipeNotAvailable",
  {},
) {}

/** The Recipe changed since the version this write was based on. Carries the latest. */
export class StaleRecipe extends Schema.TaggedError<StaleRecipe>()("StaleRecipe", {
  latest: Recipe,
}) {}

/** The Recipe fails Publish Checks, so it can't be published, or a Published Recipe can't take this edit. */
export class PublishChecksFailed extends Schema.TaggedError<PublishChecksFailed>()(
  "PublishChecksFailed",
  { checklist: Checklist },
) {}

/** A Recipe as its reader sees it. */
export const RecipeDetail = Schema.Struct({
  recipe: Recipe,
  author: MemberProfile,
  /**
   * For the owner, the Visibility the publish screen preselects: the
   * Recipe's own if it was published before, else the owner's last-used
   * choice, else Private. Null for everyone else.
   */
  suggestedVisibility: Schema.NullOr(Visibility),
})
export type RecipeDetail = typeof RecipeDetail.Type

const MY_RECIPES_PAGE = 50

/** Reads a Recipe the Member owns, Deleted or not. */
const findOwn = Effect.fn(function* (member: MemberId, id: RecipeId) {
  const store = yield* RecipeStore
  const recipe = yield* store.find(id)
  if (Option.isNone(recipe) || recipe.value.ownerId !== member) {
    return yield* new RecipeNotAvailable()
  }
  return recipe.value
})

/** Reads a Recipe the Member owns, for changing it. A Deleted Recipe must be restored first. */
const ownRecipe = Effect.fn(function* (member: MemberId, id: RecipeId) {
  const recipe = yield* findOwn(member, id)
  if (recipe.deletedAt !== null) return yield* new RecipeNotAvailable()
  return recipe
})

/** Reads a Deleted Recipe the Member owns, from Recently deleted. */
const ownDeletedRecipe = Effect.fn(function* (member: MemberId, id: RecipeId) {
  const recipe = yield* findOwn(member, id)
  if (recipe.deletedAt === null) return yield* new RecipeNotAvailable()
  return recipe
})

/** Writes `next` over `base`, or fails with the latest when another write got there first. */
const write = Effect.fn(function* (base: Recipe, next: Recipe) {
  const store = yield* RecipeStore
  if ((yield* store.update(next, base.version)) === "written") return next
  const latest = yield* store.find(base.id)
  return yield* Option.isSome(latest)
    ? Effect.fail(new StaleRecipe({ latest: latest.value }))
    : Effect.fail(new RecipeNotAvailable())
})

const requirePassing = (content: RecipeContent) => {
  const checklist = publishChecks(content)
  return failingChecks(checklist).length === 0
    ? Effect.void
    : Effect.fail(new PublishChecksFailed({ checklist }))
}

/** Starts a Draft. A Draft may break any Publish Check. */
export const createDraft = Effect.fn("createDraft")(function* (
  owner: MemberId,
  content: RecipeContent,
) {
  const store = yield* RecipeStore
  const time = yield* now
  const recipe: Recipe = {
    ...content,
    id: RecipeId.make(crypto.randomUUID()),
    ownerId: owner,
    state: "draft",
    visibility: null,
    version: 1,
    createdAt: time,
    updatedAt: time,
    firstPublishedAt: null,
    firstPublicAt: null,
    lastPublishedAt: null,
    deletedAt: null,
  }
  yield* store.insert(recipe)
  return recipe
})

/**
 * Saves the owner's edit, based on `baseVersion`. A Draft takes any edit. A
 * Published Recipe takes only an edit that passes every Publish Check, and
 * otherwise stays exactly as it was.
 */
export const saveRecipe = Effect.fn("saveRecipe")(function* (
  member: MemberId,
  id: RecipeId,
  baseVersion: number,
  content: RecipeContent,
) {
  const recipe = yield* ownRecipe(member, id)
  if (recipe.version !== baseVersion) return yield* new StaleRecipe({ latest: recipe })
  if (recipe.state === "published") yield* requirePassing(content)
  const time = yield* now
  return yield* write(recipe, {
    ...recipe,
    ...content,
    version: recipe.version + 1,
    updatedAt: time,
  })
})

/** Publishes the owner's Recipe, at `baseVersion`, if it passes every Publish Check. */
export const publishRecipe = Effect.fn("publishRecipe")(function* (
  member: MemberId,
  id: RecipeId,
  baseVersion: number,
  visibility: Visibility,
) {
  const recipe = yield* ownRecipe(member, id)
  if (recipe.version !== baseVersion) return yield* new StaleRecipe({ latest: recipe })
  yield* requirePassing(recipe)
  const time = yield* now
  return yield* write(recipe, {
    ...recipe,
    state: "published",
    visibility,
    version: recipe.version + 1,
    updatedAt: time,
    firstPublishedAt: recipe.firstPublishedAt ?? time,
    firstPublicAt: recipe.firstPublicAt ?? (visibility === "public" ? time : null),
    lastPublishedAt: time,
  })
})

/**
 * Turns the owner's Published Recipe back into a Draft (an Unpublished
 * Recipe). It keeps its Visibility, for republishing, and its first-published
 * and first-became-Public times, so republishing never moves it up the
 * Public Feed. Lifecycle changes act on the current version: they never
 * overwrite what the owner wrote, so they need no base version.
 */
export const unpublishRecipe = Effect.fn("unpublishRecipe")(function* (
  member: MemberId,
  id: RecipeId,
) {
  const recipe = yield* ownRecipe(member, id)
  if (recipe.state === "draft") return recipe
  return yield* write(recipe, { ...recipe, state: "draft", version: recipe.version + 1 })
})

/**
 * Deletes the owner's Recipe, Draft or Published: it is hidden everywhere
 * and waits in Recently deleted until it is restored or purged. Its state
 * and Visibility stay underneath, for restoring.
 */
export const deleteRecipe = Effect.fn("deleteRecipe")(function* (member: MemberId, id: RecipeId) {
  const recipe = yield* findOwn(member, id)
  if (recipe.deletedAt !== null) return recipe
  const time = yield* now
  return yield* write(recipe, { ...recipe, deletedAt: time, version: recipe.version + 1 })
})

/**
 * Brings the owner's Deleted Recipe back as it was: a Draft stays a Draft,
 * a Published Recipe returns with its Visibility. One that fails a Publish
 * Check now (a Linked Recipe cycle appeared meanwhile) comes back as a Draft.
 * Restoring is not an edit, so its last-updated time stays.
 */
export const restoreRecipe = Effect.fn("restoreRecipe")(function* (member: MemberId, id: RecipeId) {
  const recipe = yield* findOwn(member, id)
  if (recipe.deletedAt === null) return recipe
  const passing = failingChecks(publishChecks(recipe)).length === 0
  return yield* write(recipe, {
    ...recipe,
    state: recipe.state === "published" && passing ? "published" : "draft",
    deletedAt: null,
    version: recipe.version + 1,
  })
})

/**
 * Erases Recipes with everything attached. Photos go first, so a failure
 * leaves the Recipe in place for the next attempt rather than orphaning them.
 */
const purge = Effect.fn(function* (ids: ReadonlyArray<RecipeId>) {
  const store = yield* RecipeStore
  const photos = yield* PhotoStore
  yield* Effect.forEach(ids, (id) => photos.deleteRecipePhotos(id), { concurrency: 10 })
  yield* store.erase(ids)
})

/** Delete forever: erases the owner's Deleted Recipe now instead of after 30 days. */
export const deleteRecipeForever = Effect.fn("deleteRecipeForever")(function* (
  member: MemberId,
  id: RecipeId,
) {
  yield* ownDeletedRecipe(member, id)
  yield* purge([id])
})

/**
 * Erases Recipes deleted 30 or more days ago, up to `limit` of them (a run
 * must stay inside the Worker's per-invocation limits; the rest wait for
 * the next run). Returns how many it erased.
 */
export const purgeExpiredRecipes = Effect.fn("purgeExpiredRecipes")(function* (limit: number) {
  const store = yield* RecipeStore
  const time = yield* now
  const ids = yield* store.listDeletedBefore(purgeDueBefore(time), limit)
  yield* purge(ids)
  return ids.length
})

/** A Recipe as `viewer` may see it. */
export const viewRecipe = Effect.fn("viewRecipe")(function* (viewer: MemberId, id: RecipeId) {
  const store = yield* RecipeStore
  const members = yield* MemberStore
  const found = yield* store.find(id)
  if (Option.isNone(found) || recipeAccess(viewer, found.value) === "notAvailable") {
    return yield* new RecipeNotAvailable()
  }
  const recipe = found.value
  // A Recipe whose owner is gone is not available; Account Deletion refines this later.
  const author = yield* members
    .profile(recipe.ownerId)
    .pipe(Effect.mapError(() => new RecipeNotAvailable()))
  const suggestedVisibility =
    viewer === recipe.ownerId
      ? (recipe.visibility ?? (yield* store.lastUsedVisibility(viewer)) ?? "private")
      : null
  return { recipe, author, suggestedVisibility }
})

/** My Recipes: the Member's own Recipes, Drafts included, most recently edited first. */
export const myRecipes = Effect.fn("myRecipes")(function* (
  member: MemberId,
  cursor: string | null,
) {
  const store = yield* RecipeStore
  return yield* store.listOwnedBy(member, { cursor, limit: MY_RECIPES_PAGE })
})

/** Recently deleted: the Member's Deleted Recipes, most recently deleted first, with their purge dates. */
export const recentlyDeleted = Effect.fn("recentlyDeleted")(function* (member: MemberId) {
  const store = yield* RecipeStore
  const recipes = yield* store.listDeletedBy(member)
  return {
    recipes: recipes.map(({ id, title, state, deletedAt }) => ({
      id,
      title,
      state,
      deletedAt,
      purgeAt: purgeAtOf(deletedAt),
    })),
  }
})
