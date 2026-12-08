/**
 * Engagement use cases: Likes, Favorites and the reading side of a Recipe's
 * engagement. Engagement belongs to the Recipe and exists only on a
 * Published Recipe the Member can see (`recipeAccess`). A Member who loses
 * access keeps their Like and Favorite; they are hidden from that Member
 * only, and counts stay whole for everyone else.
 */
import { Effect, Option } from "effect"
import * as Schema from "effect/Schema"

import type { MemberId } from "./member.ts"
import { EngagementStore, MemberStore, now, RecipeStore } from "./ports.ts"
import { notifyLike, syncLikesNotification } from "./notifications.ts"
import type { Recipe, RecipeId, RecipePage, RecipeSummary } from "./recipe.ts"
import { recipeAccess } from "./recipe-access.ts"
import type { TotalTimeRange } from "./recipe-total-time.ts"
import { groupIdsOf, isOwnerSuspended, RecipeNotAvailable } from "./recipes.ts"

/** A Recipe's engagement as one Member sees it. */
export const Engagement = Schema.Struct({
  likeCount: Schema.Int,
  liked: Schema.Boolean,
  favorited: Schema.Boolean,
  commentCount: Schema.Int,
})
export type Engagement = typeof Engagement.Type

/** Owners can't Like their own Recipe, so Likes stay honest. */
export class CannotLikeOwnRecipe extends Schema.TaggedError<CannotLikeOwnRecipe>()(
  "CannotLikeOwnRecipe",
  {},
) {}

/** Only a Recipe's owner sees who liked it. */
export class LikersAreOwnerOnly extends Schema.TaggedError<LikersAreOwnerOnly>()(
  "LikersAreOwnerOnly",
  {},
) {}

/**
 * True when `member` may engage with `recipe`: a Published Recipe they can
 * see. `memberGroupIds` are the Groups the Member is in. Drafts have no
 * engagement, not even for their owner.
 */
export const canEngage = (
  member: MemberId,
  recipe: Recipe & { readonly ownerSuspended?: boolean },
  memberGroupIds: ReadonlyArray<string>,
) => recipe.state === "published" && recipeAccess(member, recipe, memberGroupIds) === "full"

/** The Recipe, if `member` may engage with it; RecipeNotAvailable otherwise. */
export const engageableRecipe = Effect.fn(function* (member: MemberId, id: RecipeId) {
  const store = yield* RecipeStore
  const found = yield* store.find(id)
  if (Option.isNone(found)) return yield* new RecipeNotAvailable()
  const recipe = found.value
  const ownerSuspended = member === recipe.ownerId ? false : yield* isOwnerSuspended(recipe.ownerId)
  if (!canEngage(member, { ...recipe, ownerSuspended }, yield* groupIdsOf(member))) {
    return yield* new RecipeNotAvailable()
  }
  return recipe
})

const engagementOf = Effect.fn(function* (member: MemberId, id: RecipeId) {
  const store = yield* EngagementStore
  return yield* store.engagement(member, id)
})

/** Like count, the Member's own Like and Favorite, and the Comment count. */
export const viewEngagement = Effect.fn("viewEngagement")(function* (
  member: MemberId,
  id: RecipeId,
) {
  yield* engageableRecipe(member, id)
  return yield* engagementOf(member, id)
})

/** Likes a Recipe. Liking twice is the same as liking once. */
export const likeRecipe = Effect.fn("likeRecipe")(function* (member: MemberId, id: RecipeId) {
  const recipe = yield* engageableRecipe(member, id)
  if (recipe.ownerId === member) return yield* new CannotLikeOwnRecipe()
  const store = yield* EngagementStore
  const added = yield* store.like(member, id, yield* now)
  if (added) yield* notifyLike(member, recipe)
  return yield* engagementOf(member, id)
})

/** Who liked a Recipe. Only its owner may see them, most recent Like first. */
export const recipeLikers = Effect.fn("recipeLikers")(function* (member: MemberId, id: RecipeId) {
  const recipe = yield* engageableRecipe(member, id)
  if (recipe.ownerId !== member) return yield* new LikersAreOwnerOnly()
  const store = yield* EngagementStore
  const members = yield* MemberStore
  // Every liker exists: a Member's Likes go with their account.
  return yield* Effect.forEach(yield* store.likers(id), (liker) =>
    members.profile(liker).pipe(Effect.orDie),
  )
})

/** Favorites a Recipe, privately. Owners may Favorite their own. */
export const favoriteRecipe = Effect.fn("favoriteRecipe")(function* (
  member: MemberId,
  id: RecipeId,
) {
  yield* engageableRecipe(member, id)
  const store = yield* EngagementStore
  yield* store.favorite(member, id, yield* now)
  return yield* engagementOf(member, id)
})

export const unfavoriteRecipe = Effect.fn("unfavoriteRecipe")(function* (
  member: MemberId,
  id: RecipeId,
) {
  yield* engageableRecipe(member, id)
  const store = yield* EngagementStore
  yield* store.unfavorite(member, id)
  return yield* engagementOf(member, id)
})

const FAVORITES_PAGE = 20

const summaryOf = (recipe: Recipe): RecipeSummary => ({
  id: recipe.id,
  ownerId: recipe.ownerId,
  title: recipe.title,
  description: recipe.description,
  yield: recipe.yield,
  totalTime: recipe.totalTime,
  tags: recipe.tags,
  coverPhotoId: recipe.coverPhotoId,
  state: recipe.state,
  visibility: recipe.visibility,
  updatedAt: recipe.updatedAt,
})

/**
 * The Favorites tab, most recently favorited first. A Favorite on a Recipe
 * the Member can no longer see stays stored but out of the list, and comes
 * back when access does. A page may hold fewer than its size for that reason.
 */
export const myFavorites = Effect.fn("myFavorites")(function* (
  member: MemberId,
  cursor: string | null,
  totalTime: TotalTimeRange | null = null,
) {
  const store = yield* EngagementStore
  const recipes = yield* RecipeStore
  const members = yield* MemberStore
  const page = yield* store.favoritesOf(member, { cursor, limit: FAVORITES_PAGE, totalTime })
  const memberGroupIds = yield* groupIdsOf(member)
  const found = (yield* Effect.forEach(page.recipeIds, (id) => recipes.find(id), {
    concurrency: "unbounded",
  }))
    .filter(Option.isSome)
    .map(({ value }) => value)
  const suspendedOwners = new Set(
    yield* members.hiddenMemberIds([...new Set(found.map(({ ownerId }) => ownerId))]),
  )
  return {
    recipes: found
      .filter((recipe) =>
        canEngage(
          member,
          { ...recipe, ownerSuspended: suspendedOwners.has(recipe.ownerId) },
          memberGroupIds,
        ),
      )
      .map(summaryOf),
    nextCursor: page.nextCursor,
  } satisfies RecipePage
})

/** Takes back a Like. Unliking what isn't liked changes nothing. */
export const unlikeRecipe = Effect.fn("unlikeRecipe")(function* (member: MemberId, id: RecipeId) {
  const recipe = yield* engageableRecipe(member, id)
  const store = yield* EngagementStore
  yield* store.unlike(member, id)
  yield* syncLikesNotification(recipe, yield* store.likers(id))
  return yield* engagementOf(member, id)
})
