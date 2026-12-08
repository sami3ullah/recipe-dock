/**
 * Recipe use cases: writing a Draft, saving, publishing and reading. They
 * decide access, Publish Checks and state changes; the RecipeStore only
 * persists. Time comes from the Clock port.
 */
import { Effect, Option } from "effect"
import * as Schema from "effect/Schema"

import type { GroupId } from "./group.ts"
import { NotInGroup } from "./group.ts"
import type { MemberId } from "./member.ts"
import { MemberProfile } from "./member.ts"
import { GroupStore, MemberStore, now, RecipeStore } from "./ports.ts"
import { failingChecks, publishCheckNames, publishChecks } from "./publish-checks.ts"
import type { RecipeContent } from "./recipe.ts"
import { GroupIds, Recipe, RecipeId, Visibility } from "./recipe.ts"
import { recipeAccess, withoutGroups } from "./recipe-access.ts"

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

/**
 * A Group Recipe the Member isn't in any of the Groups of: "You don't have
 * access to this Recipe".
 */
export class NoAccessToRecipe extends Schema.TaggedError<NoAccessToRecipe>()(
  "NoAccessToRecipe",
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
  /** For the owner, the Groups the publish screen preselects, alongside `suggestedVisibility`. */
  suggestedGroupIds: Schema.NullOr(GroupIds),
})
export type RecipeDetail = typeof RecipeDetail.Type

const MY_RECIPES_PAGE = 50

/** Reads a Recipe the Member owns, for changing it. */
const ownRecipe = Effect.fn(function* (member: MemberId, id: RecipeId) {
  const store = yield* RecipeStore
  const recipe = yield* store.find(id)
  if (Option.isNone(recipe) || recipe.value.ownerId !== member) {
    return yield* new RecipeNotAvailable()
  }
  return recipe.value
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
    groupIds: [],
    version: 1,
    createdAt: time,
    updatedAt: time,
    firstPublishedAt: null,
    firstPublicAt: null,
    lastPublishedAt: null,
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

/**
 * Publishes the owner's Recipe, at `baseVersion`, if it passes every Publish
 * Check, or changes a Published Recipe's Visibility and Groups. Only the
 * owner may, and only to Groups they are in. A Private Recipe is shared to
 * no Groups; the API refuses Group Visibility without one.
 */
export const publishRecipe = Effect.fn("publishRecipe")(function* (
  member: MemberId,
  id: RecipeId,
  baseVersion: number,
  visibility: Visibility,
  groupIds: ReadonlyArray<GroupId> = [],
) {
  const recipe = yield* ownRecipe(member, id)
  if (recipe.version !== baseVersion) return yield* new StaleRecipe({ latest: recipe })
  yield* requirePassing(recipe)
  const shared = visibility === "private" ? [] : [...new Set(groupIds)]
  const mine = new Set((yield* (yield* GroupStore).groupsOf(member)).map((group) => group.id))
  const outside = shared.find((groupId) => !mine.has(groupId))
  if (outside !== undefined) return yield* new NotInGroup({ memberId: member })
  const time = yield* now
  return yield* write(recipe, {
    ...recipe,
    state: "published",
    visibility,
    groupIds: shared,
    version: recipe.version + 1,
    updatedAt: time,
    firstPublishedAt: recipe.firstPublishedAt ?? time,
    firstPublicAt: recipe.firstPublicAt ?? (visibility === "public" ? time : null),
    lastPublishedAt: time,
  })
})

/** The Groups a Member is in, for `recipeAccess`. */
export const groupIdsOf = Effect.fn(function* (member: MemberId) {
  return (yield* (yield* GroupStore).groupsOf(member)).map((group) => group.id)
})

/** A Recipe as `viewer` may see it. */
export const viewRecipe = Effect.fn("viewRecipe")(function* (viewer: MemberId, id: RecipeId) {
  const store = yield* RecipeStore
  const members = yield* MemberStore
  const found = yield* store.find(id)
  if (Option.isNone(found)) return yield* new RecipeNotAvailable()
  const recipe = found.value
  const viewerGroupIds = yield* groupIdsOf(viewer)
  const access = recipeAccess(viewer, recipe, viewerGroupIds)
  if (access === "notAvailable") return yield* new RecipeNotAvailable()
  if (access === "noAccess") return yield* new NoAccessToRecipe()
  // A Recipe whose owner is gone is not available; Account Deletion refines this later.
  const author = yield* members
    .profile(recipe.ownerId)
    .pipe(Effect.mapError(() => new RecipeNotAvailable()))
  if (viewer !== recipe.ownerId) {
    return { recipe, author, suggestedVisibility: null, suggestedGroupIds: null }
  }
  const suggested = (recipe.visibility === null
    ? yield* store.lastUsedSharing(viewer)
    : recipe) ?? { visibility: "private", groupIds: [] }
  // Only Groups the owner is still in; a Group choice with none left falls back to Private.
  const { visibility, groupIds } = withoutGroups(
    suggested,
    suggested.groupIds.filter((groupId) => !viewerGroupIds.includes(groupId)),
  )
  return {
    recipe,
    author,
    suggestedVisibility: visibility ?? "private",
    suggestedGroupIds: groupIds,
  }
})

/** My Recipes: the Member's own Recipes, Drafts included, most recently edited first. */
export const myRecipes = Effect.fn("myRecipes")(function* (
  member: MemberId,
  cursor: string | null,
) {
  const store = yield* RecipeStore
  return yield* store.listOwnedBy(member, { cursor, limit: MY_RECIPES_PAGE })
})
