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
  GroupChanges,
  GroupDetail,
  GroupId,
  GroupIds,
  GroupInvite,
  GroupLimitReached,
  GroupNameMismatch,
  GroupNotAvailable,
  GroupSummary,
  InviteNotValid,
  MemberId,
  MemberNotFound,
  MemberProfile,
  NewGroup,
  NoAccessToRecipe,
  NotGroupAdmin,
  NotInGroup,
  NotSignedIn,
  ProfileChanges,
  PublishChecksFailed,
  Recipe,
  RecipeContent,
  RecipeDetail,
  RecipeId,
  RecipeNotAvailable,
  RecipePage,
  SharedRecipePage,
  sharingProblem,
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
export const NoAccessToRecipeError = NoAccessToRecipe.pipe(HttpApiSchema.status(403))
export const NotInGroupError = NotInGroup.pipe(HttpApiSchema.status(422))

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
  .add(HttpApiEndpoint.post("create", "/recipes", { payload: RecipeContent, success: Recipe }))
  .add(
    HttpApiEndpoint.get("get", "/recipes/:recipeId", {
      params: recipeParams,
      success: RecipeDetail,
      error: [RecipeNotAvailableError, NoAccessToRecipeError],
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
      payload: Schema.Struct({
        baseVersion: Schema.Int,
        visibility: Visibility,
        groupIds: Schema.optionalKey(GroupIds),
      }).check(
        Schema.makeFilter(
          ({ visibility, groupIds = [] }) => sharingProblem(visibility, groupIds) ?? true,
        ),
      ),
      success: Recipe,
      error: [RecipeNotAvailableError, StaleRecipeError, PublishChecksFailedError, NotInGroupError],
    }),
  )
  .middleware(Authentication) {}

export const GroupNotAvailableError = GroupNotAvailable.pipe(HttpApiSchema.status(404))
export const NotGroupAdminError = NotGroupAdmin.pipe(HttpApiSchema.status(403))
export const GroupLimitReachedError = GroupLimitReached.pipe(HttpApiSchema.status(409))
export const InviteNotValidError = InviteNotValid.pipe(HttpApiSchema.status(404))
export const GroupNameMismatchError = GroupNameMismatch.pipe(HttpApiSchema.status(422))

const groupParams = { groupId: GroupId }
const adminErrors = [GroupNotAvailableError, NotGroupAdminError]

/**
 * Groups. A Group the Member isn't in is GroupNotAvailable (404); a Group
 * Admin power used by a plain member is NotGroupAdmin (403).
 */
export class GroupsGroup extends HttpApiGroup.make("groups")
  .add(HttpApiEndpoint.get("myGroups", "/me/groups", { success: Schema.Array(GroupSummary) }))
  .add(
    HttpApiEndpoint.post("create", "/groups", {
      payload: NewGroup,
      success: GroupDetail,
      error: GroupLimitReachedError,
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/groups/:groupId", {
      params: groupParams,
      success: GroupDetail,
      error: GroupNotAvailableError,
    }),
  )
  .add(
    HttpApiEndpoint.get("recipes", "/groups/:groupId/recipes", {
      params: groupParams,
      query: { cursor: Schema.optional(Schema.String) },
      success: SharedRecipePage,
      error: GroupNotAvailableError,
    }),
  )
  .add(
    HttpApiEndpoint.patch("update", "/groups/:groupId", {
      params: groupParams,
      payload: GroupChanges,
      success: GroupDetail,
      error: adminErrors,
    }),
  )
  .add(
    HttpApiEndpoint.post("delete", "/groups/:groupId/delete", {
      params: groupParams,
      payload: Schema.Struct({ name: Schema.String }),
      error: [...adminErrors, GroupNameMismatchError],
    }),
  )
  .add(
    HttpApiEndpoint.post("leave", "/groups/:groupId/leave", {
      params: groupParams,
      error: GroupNotAvailableError,
    }),
  )
  .add(
    HttpApiEndpoint.post("removeMember", "/groups/:groupId/members/:memberId/remove", {
      params: { ...groupParams, memberId: MemberId },
      payload: Schema.Struct({ resetInvite: Schema.Boolean }),
      error: adminErrors,
    }),
  )
  .add(
    HttpApiEndpoint.post("makeAdmin", "/groups/:groupId/members/:memberId/make-admin", {
      params: { ...groupParams, memberId: MemberId },
      success: GroupDetail,
      error: [...adminErrors, NotInGroupError],
    }),
  )
  .add(
    HttpApiEndpoint.post("resetInvite", "/groups/:groupId/invite/reset", {
      params: groupParams,
      success: GroupDetail,
      error: adminErrors,
    }),
  )
  .add(
    HttpApiEndpoint.post("removeRecipe", "/groups/:groupId/recipes/:recipeId/remove", {
      params: { ...groupParams, ...recipeParams },
      error: adminErrors,
    }),
  )
  .add(
    HttpApiEndpoint.post("join", "/invites/:inviteToken/join", {
      params: { inviteToken: Schema.String },
      success: GroupDetail,
      error: [InviteNotValidError, GroupLimitReachedError],
    }),
  )
  .middleware(Authentication) {}

/**
 * The join screen behind an invite link. Open to logged-out visitors, who
 * sign in with Google before "Join".
 */
export class InvitesGroup extends HttpApiGroup.make("invites").add(
  HttpApiEndpoint.get("get", "/invites/:inviteToken", {
    params: { inviteToken: Schema.String },
    success: GroupInvite,
    error: InviteNotValidError,
  }),
) {}

export class Api extends HttpApi.make("recipe-dock")
  .add(SystemGroup)
  .add(MembersGroup)
  .add(RecipesGroup)
  .add(GroupsGroup)
  .add(InvitesGroup)
  .prefix("/api") {}
