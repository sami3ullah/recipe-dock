import type { Effect, Option } from "effect"
import { Clock, Context } from "effect"

import type {
  MemberId,
  MemberNotFound,
  MemberProfile,
  NotSignedIn,
  ProfileChanges,
} from "./member.ts"
import type { Comment, CommentId } from "./comment.ts"
import type { Recipe, RecipeId, RecipePage, Visibility } from "./recipe.ts"

/**
 * Who is making this request. Implemented by packages/server with Better Auth
 * (sessions in D1, checked on every request). Tests swap in a fake.
 */
export class AuthSession extends Context.Service<
  AuthSession,
  {
    readonly currentMemberId: (request: Request) => Effect.Effect<MemberId, NotSignedIn>
  }
>()("recipe-dock/AuthSession") {}

/** Reads and writes Members. Implemented with Drizzle on D1. */
export class MemberStore extends Context.Service<
  MemberStore,
  {
    readonly profile: (id: MemberId) => Effect.Effect<MemberProfile, MemberNotFound>
    /** Applies a Member's own changes. A display name set here outlives every Google sign-in. */
    readonly updateProfile: (
      id: MemberId,
      changes: ProfileChanges,
    ) => Effect.Effect<MemberProfile, MemberNotFound>
  }
>()("recipe-dock/MemberStore") {}

/**
 * Reads and writes Recipes. Implemented with Drizzle on D1. It stores what
 * it is given: access, Publish Checks and state changes are decided by the
 * use cases in `recipes.ts`, never here.
 */
export class RecipeStore extends Context.Service<
  RecipeStore,
  {
    readonly insert: (recipe: Recipe) => Effect.Effect<void>
    readonly find: (id: RecipeId) => Effect.Effect<Option.Option<Recipe>>
    /** Every Recipe, whoever owns it, with an Ingredient linked to `id`. */
    readonly findLinkingTo: (id: RecipeId) => Effect.Effect<ReadonlyArray<Recipe>>
    /** The Recipes among `ids` that exist, in no particular order. */
    readonly findMany: (ids: ReadonlyArray<RecipeId>) => Effect.Effect<ReadonlyArray<Recipe>>
    /**
     * Replaces the stored Recipe only if it is still at `baseVersion`, so two
     * devices can never silently overwrite each other.
     */
    readonly update: (recipe: Recipe, baseVersion: number) => Effect.Effect<"written" | "stale">
    /** The owner's Recipes, Deleted Recipes left out, most recently edited first. */
    readonly listOwnedBy: (
      ownerId: MemberId,
      page: { readonly cursor: string | null; readonly limit: number },
    ) => Effect.Effect<RecipePage>
    /**
     * The Recipes `member` may see (as `recipeAccess` decides), whose title
     * contains `query` (any case), most recently edited first. Offered by
     * "Link a recipe".
     */
    readonly listLinkable: (
      member: MemberId,
      page: { readonly query: string; readonly cursor: string | null; readonly limit: number },
    ) => Effect.Effect<RecipePage>
    /** The Visibility of the owner's most recently published Recipe, if any. */
    readonly lastUsedVisibility: (ownerId: MemberId) => Effect.Effect<Visibility | null>
    /** Up to `limit` Recipes deleted at or before `deletedBy`, oldest deletion first. */
    readonly listDeletedBefore: (
      deletedBy: number,
      limit: number,
    ) => Effect.Effect<ReadonlyArray<RecipeId>>
    /**
     * Erases Recipes for good, with everything stored about them (Comments,
     * Likes, Favorites, Reports, Notifications: their tables cascade from the
     * Recipe row). Photo objects are the PhotoStore's, erased separately.
     */
    readonly erase: (ids: ReadonlyArray<RecipeId>) => Effect.Effect<void>
    /** The owner's Deleted Recipes, most recently deleted first. */
    readonly listDeletedBy: (
      ownerId: MemberId,
    ) => Effect.Effect<
      ReadonlyArray<Pick<Recipe, "id" | "title" | "state"> & { readonly deletedAt: number }>
    >
  }
>()("recipe-dock/RecipeStore") {}

/** A Recipe's engagement as one Member sees it (see `engagement.ts`). */
export interface EngagementCounts {
  readonly likeCount: number
  readonly liked: boolean
  readonly favorited: boolean
  readonly commentCount: number
}

/**
 * Reads and writes Likes, Favorites and Comments. Implemented with Drizzle on
 * D1. It never decides who may engage: the use cases in `engagement.ts` and
 * `comments.ts` do, through `recipeAccess`.
 */
export class EngagementStore extends Context.Service<
  EngagementStore,
  {
    /** Counts over every Member, plus `member`'s own Like and Favorite. */
    readonly engagement: (member: MemberId, recipe: RecipeId) => Effect.Effect<EngagementCounts>
    /** Idempotent: a second Like keeps the first. */
    readonly like: (member: MemberId, recipe: RecipeId, at: number) => Effect.Effect<void>
    readonly unlike: (member: MemberId, recipe: RecipeId) => Effect.Effect<void>
    /** Everyone who liked the Recipe, most recent Like first. */
    readonly likers: (recipe: RecipeId) => Effect.Effect<ReadonlyArray<MemberId>>
    /** Idempotent: a second Favorite keeps the first one's time. */
    readonly favorite: (member: MemberId, recipe: RecipeId, at: number) => Effect.Effect<void>
    readonly unfavorite: (member: MemberId, recipe: RecipeId) => Effect.Effect<void>
    /** The Member's Favorites, most recently favorited first, whether or not they can still see them. */
    readonly favoritesOf: (
      member: MemberId,
      page: { readonly cursor: string | null; readonly limit: number },
    ) => Effect.Effect<{
      readonly recipeIds: ReadonlyArray<RecipeId>
      readonly nextCursor: string | null
    }>
    readonly insertComment: (comment: Comment) => Effect.Effect<void>
    readonly findComment: (id: CommentId) => Effect.Effect<Option.Option<Comment>>
    /** Replaces the stored Comment (an edit or a soft delete). */
    readonly updateComment: (comment: Comment) => Effect.Effect<void>
    /** Every Comment on the Recipe, deleted ones included, oldest first. */
    readonly commentsOn: (recipe: RecipeId) => Effect.Effect<ReadonlyArray<Comment>>
    /** How many Comments the Member has posted since `since`, deleted ones included. */
    readonly commentsPostedSince: (author: MemberId, since: number) => Effect.Effect<number>
  }
>()("recipe-dock/EngagementStore") {}

/**
 * Photo objects (Cover Photos; later Import Originals). Implemented on R2.
 * The upload side (presigned URLs, confirming stored objects) arrives with
 * Cover Photos.
 */
export class PhotoStore extends Context.Service<
  PhotoStore,
  {
    /**
     * Deletes every photo object of a Recipe: its Cover Photo copies, current
     * and replaced. Deleting what isn't there is not an error.
     */
    readonly deleteRecipePhotos: (id: RecipeId) => Effect.Effect<void>
  }
>()("recipe-dock/PhotoStore") {}

/**
 * The Clock port. Every time-based rule reads time through Effect's `Clock`
 * (a `Context.Reference` with a live default), never `Date.now()`, so tests
 * can provide a controllable clock. Use `now` rather than reaching for Date.
 */
export const now: Effect.Effect<number> = Clock.currentTimeMillis
