/**
 * The `/api/*` contract. No handlers and nothing Cloudflare-specific here, so
 * the browser's `api` client can `import type` it without pulling in server
 * code. Better Auth owns `/api/auth/*` and is routed before this API.
 */
import { Context, Schema } from "effect"
import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiMiddleware,
  HttpApiSchema,
} from "effect/http-api"

import {
  CannotChangeComment,
  CannotLikeOwnRecipe,
  CommentEdit,
  CommentId,
  CommentNotAvailable,
  CommentRateLimited,
  CommentThread,
  CommentView,
  NewComment,
  RepliesAreOneLevel,
  Engagement,
  LikersAreOwnerOnly,
  MemberId,
  MemberNotFound,
  MemberProfile,
  NotSignedIn,
  ProfileChanges,
  PublishChecksFailed,
  Recipe,
  RecipeContent,
  RecipeDetail,
  RecipeId,
  RecipeNotAvailable,
  RecipePage,
  RecentlyDeleted,
  StaleRecipe,
  Visibility,
} from "@recipe-dock/domain"

export class CurrentMember extends Context.Service<CurrentMember, MemberId>()(
  "recipe-dock/CurrentMember",
) {}

export const NotSignedInError = NotSignedIn.pipe(HttpApiSchema.status(401))

export class Authentication extends HttpApiMiddleware.Service<
  Authentication,
  { provides: CurrentMember }
>()("recipe-dock/Authentication", { error: NotSignedInError }) {}

export class SystemGroup extends HttpApiGroup.make("system").add(
  HttpApiEndpoint.get("health", "/health", {
    success: Schema.Struct({ status: Schema.Literal("ok"), time: Schema.Number }),
  }),
) {}

export const MemberNotFoundError = MemberNotFound.pipe(HttpApiSchema.status(404))

export class MembersGroup extends HttpApiGroup.make("members")
  .add(HttpApiEndpoint.get("me", "/me", { success: MemberProfile }))
  .add(
    HttpApiEndpoint.patch("updateMe", "/me", { payload: ProfileChanges, success: MemberProfile }),
  )
  .add(
    HttpApiEndpoint.get("profile", "/members/:memberId", {
      params: { memberId: MemberId },
      success: MemberProfile,
      error: MemberNotFoundError,
    }),
  )
  .middleware(Authentication) {}

export const RecipeNotAvailableError = RecipeNotAvailable.pipe(HttpApiSchema.status(404))
export const StaleRecipeError = StaleRecipe.pipe(HttpApiSchema.status(409))
export const PublishChecksFailedError = PublishChecksFailed.pipe(HttpApiSchema.status(422))

const recipeParams = { recipeId: RecipeId }

/**
 * Recipes. Every write of content names the version it was based on
 * (`baseVersion`) and fails with StaleRecipe (409, carrying the latest) when
 * it is out of date. Lifecycle changes (unpublish, delete, restore, delete
 * forever) act on the current version, since they never overwrite content.
 * Anything the Member may not see or change is RecipeNotAvailable (404).
 */
export class RecipesGroup extends HttpApiGroup.make("recipes")
  .add(
    HttpApiEndpoint.get("myRecipes", "/me/recipes", {
      query: { cursor: Schema.optional(Schema.String) },
      success: RecipePage,
    }),
  )
  .add(
    HttpApiEndpoint.get("linkable", "/me/linkable-recipes", {
      query: { q: Schema.optional(Schema.String), cursor: Schema.optional(Schema.String) },
      success: RecipePage,
    }),
  )
  .add(HttpApiEndpoint.post("create", "/recipes", { payload: RecipeContent, success: Recipe }))
  .add(
    HttpApiEndpoint.get("get", "/recipes/:recipeId", {
      params: recipeParams,
      success: RecipeDetail,
      error: RecipeNotAvailableError,
    }),
  )
  .add(
    HttpApiEndpoint.put("save", "/recipes/:recipeId", {
      params: recipeParams,
      payload: Schema.Struct({ baseVersion: Schema.Int, content: RecipeContent }),
      success: Recipe,
      error: [RecipeNotAvailableError, StaleRecipeError, PublishChecksFailedError],
    }),
  )
  .add(
    HttpApiEndpoint.post("publish", "/recipes/:recipeId/publish", {
      params: recipeParams,
      payload: Schema.Struct({ baseVersion: Schema.Int, visibility: Visibility }),
      success: Recipe,
      error: [RecipeNotAvailableError, StaleRecipeError, PublishChecksFailedError],
    }),
  )
  .add(
    HttpApiEndpoint.post("unpublish", "/recipes/:recipeId/unpublish", {
      params: recipeParams,
      success: Recipe,
      error: [RecipeNotAvailableError, StaleRecipeError],
    }),
  )
  .add(
    HttpApiEndpoint.delete("delete", "/recipes/:recipeId", {
      params: recipeParams,
      success: Recipe,
      error: [RecipeNotAvailableError, StaleRecipeError],
    }),
  )
  .add(
    HttpApiEndpoint.post("restore", "/recipes/:recipeId/restore", {
      params: recipeParams,
      success: Recipe,
      error: [RecipeNotAvailableError, StaleRecipeError],
    }),
  )
  .add(HttpApiEndpoint.get("recentlyDeleted", "/me/recently-deleted", { success: RecentlyDeleted }))
  .add(
    HttpApiEndpoint.delete("deleteForever", "/me/recently-deleted/:recipeId", {
      params: recipeParams,
      error: RecipeNotAvailableError,
    }),
  )
  .add(
    HttpApiEndpoint.get("linksToShare", "/recipes/:recipeId/links-to-share", {
      params: recipeParams,
      success: Schema.Array(Recipe),
      error: RecipeNotAvailableError,
    }),
  )
  .middleware(Authentication) {}

export const CannotLikeOwnRecipeError = CannotLikeOwnRecipe.pipe(HttpApiSchema.status(403))
export const LikersAreOwnerOnlyError = LikersAreOwnerOnly.pipe(HttpApiSchema.status(403))
export const CommentNotAvailableError = CommentNotAvailable.pipe(HttpApiSchema.status(404))
export const CannotChangeCommentError = CannotChangeComment.pipe(HttpApiSchema.status(403))
export const RepliesAreOneLevelError = RepliesAreOneLevel.pipe(HttpApiSchema.status(422))
export const CommentRateLimitedError = CommentRateLimited.pipe(HttpApiSchema.status(429))

const commentParams = { commentId: CommentId }

/**
 * Likes, Favorites and Comments. They exist only on a Published Recipe the
 * Member can see; anything else is RecipeNotAvailable (404). Like and
 * Favorite are idempotent: PUT sets, DELETE clears.
 */
export class EngagementGroup extends HttpApiGroup.make("engagement")
  .add(
    HttpApiEndpoint.get("engagement", "/recipes/:recipeId/engagement", {
      params: recipeParams,
      success: Engagement,
      error: RecipeNotAvailableError,
    }),
  )
  .add(
    HttpApiEndpoint.put("like", "/recipes/:recipeId/like", {
      params: recipeParams,
      success: Engagement,
      error: [RecipeNotAvailableError, CannotLikeOwnRecipeError],
    }),
  )
  .add(
    HttpApiEndpoint.delete("unlike", "/recipes/:recipeId/like", {
      params: recipeParams,
      success: Engagement,
      error: RecipeNotAvailableError,
    }),
  )
  .add(
    HttpApiEndpoint.get("likers", "/recipes/:recipeId/likers", {
      params: recipeParams,
      success: Schema.Array(MemberProfile),
      error: [RecipeNotAvailableError, LikersAreOwnerOnlyError],
    }),
  )
  .add(
    HttpApiEndpoint.put("favorite", "/recipes/:recipeId/favorite", {
      params: recipeParams,
      success: Engagement,
      error: RecipeNotAvailableError,
    }),
  )
  .add(
    HttpApiEndpoint.delete("unfavorite", "/recipes/:recipeId/favorite", {
      params: recipeParams,
      success: Engagement,
      error: RecipeNotAvailableError,
    }),
  )
  .add(
    HttpApiEndpoint.get("myFavorites", "/me/favorites", {
      query: { cursor: Schema.optional(Schema.String) },
      success: RecipePage,
    }),
  )
  .add(
    HttpApiEndpoint.get("comments", "/recipes/:recipeId/comments", {
      params: recipeParams,
      success: CommentThread,
      error: RecipeNotAvailableError,
    }),
  )
  .add(
    HttpApiEndpoint.post("comment", "/recipes/:recipeId/comments", {
      params: recipeParams,
      payload: NewComment,
      success: CommentView,
      error: [
        RecipeNotAvailableError,
        CommentNotAvailableError,
        RepliesAreOneLevelError,
        CommentRateLimitedError,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.patch("editComment", "/comments/:commentId", {
      params: commentParams,
      payload: CommentEdit,
      success: CommentView,
      error: [RecipeNotAvailableError, CommentNotAvailableError, CannotChangeCommentError],
    }),
  )
  .add(
    HttpApiEndpoint.delete("deleteComment", "/comments/:commentId", {
      params: commentParams,
      error: [RecipeNotAvailableError, CommentNotAvailableError, CannotChangeCommentError],
    }),
  )
  .middleware(Authentication) {}

export class Api extends HttpApi.make("recipe-dock")
  .add(SystemGroup)
  .add(MembersGroup)
  .add(RecipesGroup)
  .add(EngagementGroup)
  .prefix("/api") {}
