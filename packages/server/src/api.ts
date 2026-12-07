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
  ConfirmedPhoto,
  CoverUpload,
  CoverUploadRequest,
  MemberId,
  MemberNotFound,
  MemberProfile,
  NotSignedIn,
  PhotoCopy,
  PhotoId,
  PhotoNotUploaded,
  PhotoRefused,
  ProfileChanges,
  PublishChecksFailed,
  Recipe,
  RecipeContent,
  RecipeDetail,
  RecipeId,
  RecipeNotAvailable,
  RecipePage,
  StaleRecipe,
  TagSuggestions,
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
export const PhotoRefusedError = PhotoRefused.pipe(HttpApiSchema.status(422))
export const PhotoNotUploadedError = PhotoNotUploaded.pipe(HttpApiSchema.status(422))

const recipeParams = { recipeId: RecipeId }

/**
 * Recipes. Every write names the version it was based on (`baseVersion`) and
 * fails with StaleRecipe (409, carrying the latest) when it is out of date.
 * Anything the Member may not see or change is RecipeNotAvailable (404).
 */
export class RecipesGroup extends HttpApiGroup.make("recipes")
  .add(
    HttpApiEndpoint.get("myRecipes", "/me/recipes", {
      query: { cursor: Schema.optional(Schema.String) },
      success: RecipePage,
    }),
  )
  .add(HttpApiEndpoint.get("myTags", "/me/tags", { success: TagSuggestions }))
  .add(
    HttpApiEndpoint.post("create", "/recipes", {
      payload: RecipeContent,
      success: Recipe,
      error: PhotoNotUploadedError,
    }),
  )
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
      error: [
        RecipeNotAvailableError,
        StaleRecipeError,
        PublishChecksFailedError,
        PhotoNotUploadedError,
      ],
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
    /** The image itself (a JPEG), cacheable by the browser: a photo never changes. */
    HttpApiEndpoint.get("coverPhoto", "/recipes/:recipeId/cover/:photoId/:copy", {
      params: { recipeId: RecipeId, photoId: PhotoId, copy: PhotoCopy },
      success: Schema.Void,
      error: RecipeNotAvailableError,
    }),
  )
  .middleware(Authentication) {}

/**
 * Cover Photo uploads: ask for presigned upload URLs (type and size signed
 * in), PUT both copies straight to storage, then confirm. A confirmed photo
 * can be saved as a Recipe's `coverPhotoId`.
 */
export class PhotosGroup extends HttpApiGroup.make("photos")
  .add(
    HttpApiEndpoint.post("requestCoverUpload", "/photos/covers", {
      payload: CoverUploadRequest,
      success: CoverUpload,
      error: PhotoRefusedError,
    }),
  )
  .add(
    HttpApiEndpoint.post("confirmCover", "/photos/covers/:photoId/confirm", {
      params: { photoId: PhotoId },
      success: ConfirmedPhoto,
      error: PhotoNotUploadedError,
    }),
  )
  .middleware(Authentication) {}

export class Api extends HttpApi.make("recipe-dock")
  .add(SystemGroup)
  .add(MembersGroup)
  .add(RecipesGroup)
  .add(PhotosGroup)
  .prefix("/api") {}
