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
  AccountDeletionScheduled,
  AccountPendingDeletion,
  AccountSuspended,
  AlreadyReported,
  CannotChangeComment,
  CannotLikeOwnRecipe,
  CannotReportOwnContent,
  CannotReportTarget,
  CannotSuspendSelf,
  CommentEdit,
  CommentId,
  CommentNotAvailable,
  CommentRateLimited,
  CommentThread,
  CommentView,
  ConfirmedPhoto,
  CoverUpload,
  CoverUploadRequest,
  CreateImportRequest,
  DataExportId,
  DataExportView,
  DeleteAccountRequest,
  DeleteConfirmationMismatch,
  Engagement,
  ExportNotAvailable,
  ExportRateLimited,
  FilteredRecipesResponseSchema,
  GroupChanges,
  GroupDetail,
  GroupId,
  GroupIds,
  GroupInvite,
  GroupLimitReached,
  GroupNameMismatch,
  GroupNotAvailable,
  GroupSummary,
  ImportCannotCancel,
  ImportCannotRetry,
  ImportId,
  ImportInvalidInput,
  ImportNotAvailable,
  ImportView,
  InviteNotValid,
  LikersAreOwnerOnly,
  ModerationDecision,
  NewComment,
  NewReport,
  NotModerator,
  RepliesAreOneLevel,
  MemberId,
  MemberNotFound,
  MemberProfile,
  NewGroup,
  NoAccessToRecipe,
  NotificationId,
  NotificationPage,
  NotGroupAdmin,
  NotInGroup,
  NotSignedIn,
  Original,
  OriginalId,
  OriginalNotAvailable,
  OriginalPhotoUpload,
  OriginalPhotoUploadRequest,
  PartId,
  PhotoCopy,
  PhotoId,
  PhotoNotUploaded,
  PhotoRefused,
  ProfileChanges,
  PublicFeedPage,
  PublishChecksFailed,
  QuickFiltersResponseSchema,
  Recipe,
  RecipeContent,
  RecipeDetail,
  RecipeHiddenByModerator,
  RecipeId,
  RecipeNotAvailable,
  RecipePage,
  RecentlyDeleted,
  Report,
  ReportAlreadyResolved,
  ReportId,
  ReportNotFound,
  ReportQueueItem,
  SearchPage,
  SearchSuggestions,
  SharedRecipePage,
  sharingProblem,
  StaleRecipe,
  SuspensionRecord,
  TagSuggestions,
  TotalTimeFilter,
  UpdateQuickFiltersRequest,
  Visibility,
} from "@recipe-dock/domain"

export class CurrentMember extends Context.Service<CurrentMember, MemberId>()(
  "recipe-dock/CurrentMember",
) {}

export const NotSignedInError = NotSignedIn.pipe(HttpApiSchema.status(401))
export const AccountSuspendedError = AccountSuspended.pipe(HttpApiSchema.status(403))
export const AccountPendingDeletionError = AccountPendingDeletion.pipe(HttpApiSchema.status(403))

export class Authentication extends HttpApiMiddleware.Service<
  Authentication,
  { provides: CurrentMember }
>()("recipe-dock/Authentication", {
  error: [NotSignedInError, AccountSuspendedError, AccountPendingDeletionError],
}) {}

/** Allows suspended Members so they can still use "Download my data" (#50). */
export class AuthenticationAllowSuspended extends HttpApiMiddleware.Service<
  AuthenticationAllowSuspended,
  { provides: CurrentMember }
>()("recipe-dock/AuthenticationAllowSuspended", {
  error: [NotSignedInError, AccountPendingDeletionError],
}) {}

/** Allows Members in the 30-day Account Deletion grace period to restore their account. */
export class AuthenticationAllowPendingDeletion extends HttpApiMiddleware.Service<
  AuthenticationAllowPendingDeletion,
  { provides: CurrentMember }
>()("recipe-dock/AuthenticationAllowPendingDeletion", {
  error: [NotSignedInError, AccountSuspendedError],
}) {}

export class SystemGroup extends HttpApiGroup.make("system").add(
  HttpApiEndpoint.get("health", "/health", {
    success: Schema.Struct({ status: Schema.Literal("ok"), time: Schema.Number }),
  }),
) {}

export const MemberNotFoundError = MemberNotFound.pipe(HttpApiSchema.status(404))
export const GroupNotAvailableError = GroupNotAvailable.pipe(HttpApiSchema.status(404))
export const DeleteConfirmationMismatchError = DeleteConfirmationMismatch.pipe(
  HttpApiSchema.status(422),
)

export class MembersGroup extends HttpApiGroup.make("members")
  .add(HttpApiEndpoint.get("me", "/me", { success: MemberProfile }))
  .add(
    HttpApiEndpoint.patch("updateMe", "/me", { payload: ProfileChanges, success: MemberProfile }),
  )
  .add(
    HttpApiEndpoint.post("deleteAccount", "/me/delete-account", {
      payload: DeleteAccountRequest,
      success: AccountDeletionScheduled,
      error: DeleteConfirmationMismatchError,
    }),
  )
  .add(
    HttpApiEndpoint.get("profile", "/members/:memberId", {
      params: { memberId: MemberId },
      success: MemberProfile,
      error: MemberNotFoundError,
    }),
  )
  .add(
    HttpApiEndpoint.get("recipes", "/members/:memberId/recipes", {
      params: { memberId: MemberId },
      query: {
        cursor: Schema.optional(Schema.String),
        totalTime: Schema.optional(TotalTimeFilter),
      },
      success: RecipePage,
      error: MemberNotFoundError,
    }),
  )
  .middleware(Authentication) {}

export const RecipeNotAvailableError = RecipeNotAvailable.pipe(HttpApiSchema.status(404))
export const RecipeHiddenByModeratorError = RecipeHiddenByModerator.pipe(HttpApiSchema.status(403))
export const StaleRecipeError = StaleRecipe.pipe(HttpApiSchema.status(409))
export const PublishChecksFailedError = PublishChecksFailed.pipe(HttpApiSchema.status(422))
export const NoAccessToRecipeError = NoAccessToRecipe.pipe(HttpApiSchema.status(403))
export const NotInGroupError = NotInGroup.pipe(HttpApiSchema.status(422))
export const PhotoRefusedError = PhotoRefused.pipe(HttpApiSchema.status(422))
export const PhotoNotUploadedError = PhotoNotUploaded.pipe(HttpApiSchema.status(422))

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
    HttpApiEndpoint.get("list", "/recipes", {
      query: {
        scope: Schema.optional(
          Schema.Literals(["accessible", "favorites", "public", "group", "member"]),
        ),
        groupId: Schema.optional(GroupId),
        memberId: Schema.optional(MemberId),
        q: Schema.optional(Schema.String),
        maxTime: Schema.optional(Schema.String),
        time: Schema.optional(Schema.String),
        mealType: Schema.optional(Schema.Union([Schema.String, Schema.Array(Schema.String)])),
        cuisine: Schema.optional(Schema.Union([Schema.String, Schema.Array(Schema.String)])),
        foodCategory: Schema.optional(Schema.Union([Schema.String, Schema.Array(Schema.String)])),
        tag: Schema.optional(Schema.Union([Schema.String, Schema.Array(Schema.String)])),
        page: Schema.optional(Schema.String),
        pageSize: Schema.optional(Schema.String),
      },
      success: FilteredRecipesResponseSchema,
      error: [GroupNotAvailableError, MemberNotFoundError],
    }),
  )
  .add(
    HttpApiEndpoint.get("myRecipes", "/me/recipes", {
      query: {
        cursor: Schema.optional(Schema.String),
        totalTime: Schema.optional(TotalTimeFilter),
      },
      success: RecipePage,
    }),
  )
  .add(
    HttpApiEndpoint.get("publicFeed", "/public-feed", {
      query: {
        cursor: Schema.optional(Schema.String),
        totalTime: Schema.optional(TotalTimeFilter),
      },
      success: PublicFeedPage,
    }),
  )
  .add(
    HttpApiEndpoint.get("linkable", "/me/linkable-recipes", {
      query: { q: Schema.optional(Schema.String), cursor: Schema.optional(Schema.String) },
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
      error: [RecipeNotAvailableError, NoAccessToRecipeError],
    }),
  )
  .add(
    HttpApiEndpoint.put("save", "/recipes/:recipeId", {
      params: recipeParams,
      payload: Schema.Struct({
        baseVersion: Schema.Int,
        content: RecipeContent,
        resolvedSpotIds: Schema.optionalKey(Schema.Array(PartId)),
      }),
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
    HttpApiEndpoint.post("confirmOriginal", "/recipes/:recipeId/confirm-original", {
      params: recipeParams,
      success: Recipe,
      error: [RecipeNotAvailableError, StaleRecipeError],
    }),
  )
  .add(
    HttpApiEndpoint.post("resolveSpot", "/recipes/:recipeId/spots/:spotId/resolve", {
      params: { recipeId: RecipeId, spotId: PartId },
      success: Recipe,
      error: [RecipeNotAvailableError, StaleRecipeError],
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
      error: [
        RecipeNotAvailableError,
        RecipeHiddenByModeratorError,
        StaleRecipeError,
        PublishChecksFailedError,
        NotInGroupError,
      ],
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
      query: {
        cursor: Schema.optional(Schema.String),
        totalTime: Schema.optional(TotalTimeFilter),
      },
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
      query: {
        cursor: Schema.optional(Schema.String),
        totalTime: Schema.optional(TotalTimeFilter),
      },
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

/**
 * Public Cover Photos for logged-out teaser visitors. Only serves the
 * current Cover Photo of a Published Public Recipe.
 */
export class PublicGroup extends HttpApiGroup.make("public").add(
  HttpApiEndpoint.get("coverPhoto", "/public/recipes/:recipeId/cover/:photoId/:copy", {
    params: { recipeId: RecipeId, photoId: PhotoId, copy: PhotoCopy },
    success: Schema.Void,
    error: RecipeNotAvailableError,
  }),
) {}

/**
 * In-app Notifications: list, unread count, mark all read (on bell tap) and
 * mark one read (on toast tap).
 */
export class NotificationsGroup extends HttpApiGroup.make("notifications")
  .add(
    HttpApiEndpoint.get("list", "/me/notifications", {
      query: { cursor: Schema.optional(Schema.String) },
      success: NotificationPage,
    }),
  )
  .add(
    HttpApiEndpoint.get("unreadCount", "/me/notifications/unread-count", {
      success: Schema.Struct({ count: Schema.Int }),
    }),
  )
  .add(HttpApiEndpoint.post("markAllRead", "/me/notifications/read-all"))
  .add(
    HttpApiEndpoint.post("markRead", "/me/notifications/:notificationId/read", {
      params: { notificationId: NotificationId },
    }),
  )
  .middleware(Authentication) {}

/**
 * Search over Published Recipes the Member can see, with optional Group scope
 * and Total Time chip filter, plus live suggestions.
 */
export class SearchGroup extends HttpApiGroup.make("search")
  .add(
    HttpApiEndpoint.get("recipes", "/search", {
      query: {
        q: Schema.optional(Schema.String),
        groupId: Schema.optional(GroupId),
        totalTime: Schema.optional(TotalTimeFilter),
        cursor: Schema.optional(Schema.String),
      },
      success: SearchPage,
      error: GroupNotAvailableError,
    }),
  )
  .add(
    HttpApiEndpoint.get("suggestions", "/search/suggestions", {
      query: {
        q: Schema.optional(Schema.String),
        groupId: Schema.optional(GroupId),
        totalTime: Schema.optional(TotalTimeFilter),
      },
      success: SearchSuggestions,
      error: GroupNotAvailableError,
    }),
  )
  .middleware(Authentication) {}

export const CannotReportOwnContentError = CannotReportOwnContent.pipe(HttpApiSchema.status(403))
export const CannotReportTargetError = CannotReportTarget.pipe(HttpApiSchema.status(422))
export const AlreadyReportedError = AlreadyReported.pipe(HttpApiSchema.status(409))
export const NotModeratorError = NotModerator.pipe(HttpApiSchema.status(403))
export const ReportNotFoundError = ReportNotFound.pipe(HttpApiSchema.status(404))
export const ReportAlreadyResolvedError = ReportAlreadyResolved.pipe(HttpApiSchema.status(409))
export const CannotSuspendSelfError = CannotSuspendSelf.pipe(HttpApiSchema.status(422))

const reportParams = { reportId: ReportId }

/**
 * Reports and moderation: Members report Public Recipes or Comments on them;
 * Moderators (role set outside the app) review the queue, dismiss, hide with
 * a reason, restore, or suspend an account.
 */
export class ModerationGroup extends HttpApiGroup.make("moderation")
  .add(
    HttpApiEndpoint.post("reportRecipe", "/recipes/:recipeId/reports", {
      params: recipeParams,
      payload: NewReport,
      success: Report,
      error: [
        RecipeNotAvailableError,
        CannotReportOwnContentError,
        CannotReportTargetError,
        AlreadyReportedError,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.post("reportComment", "/comments/:commentId/reports", {
      params: commentParams,
      payload: NewReport,
      success: Report,
      error: [
        RecipeNotAvailableError,
        CommentNotAvailableError,
        CannotReportOwnContentError,
        CannotReportTargetError,
        AlreadyReportedError,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.get("status", "/moderation/status", {
      success: Schema.Struct({ isModerator: Schema.Boolean }),
    }),
  )
  .add(
    HttpApiEndpoint.get("queue", "/moderation/queue", {
      query: { status: Schema.optional(Schema.Literals(["open", "all"])) },
      success: Schema.Array(ReportQueueItem),
      error: NotModeratorError,
    }),
  )
  .add(
    HttpApiEndpoint.post("dismiss", "/moderation/reports/:reportId/dismiss", {
      params: reportParams,
      success: Report,
      error: [NotModeratorError, ReportNotFoundError, ReportAlreadyResolvedError],
    }),
  )
  .add(
    HttpApiEndpoint.post("hide", "/moderation/reports/:reportId/hide", {
      params: reportParams,
      payload: ModerationDecision,
      success: Report,
      error: [NotModeratorError, ReportNotFoundError],
    }),
  )
  .add(
    HttpApiEndpoint.post("restore", "/moderation/reports/:reportId/restore", {
      params: reportParams,
      success: Report,
      error: [NotModeratorError, ReportNotFoundError],
    }),
  )
  .add(
    HttpApiEndpoint.post("suspend", "/moderation/members/:memberId/suspend", {
      params: { memberId: MemberId },
      payload: ModerationDecision,
      success: SuspensionRecord,
      error: [NotModeratorError, MemberNotFoundError, CannotSuspendSelfError],
    }),
  )
  .middleware(Authentication) {}

export const ImportNotAvailableError = ImportNotAvailable.pipe(HttpApiSchema.status(404))
export const OriginalNotAvailableError = OriginalNotAvailable.pipe(HttpApiSchema.status(404))
export const ImportCannotCancelError = ImportCannotCancel.pipe(HttpApiSchema.status(409))
export const ImportCannotRetryError = ImportCannotRetry.pipe(HttpApiSchema.status(409))
export const ImportInvalidInputError = ImportInvalidInput.pipe(HttpApiSchema.status(422))

/**
 * Import from photos (1-5) or pasted text (up to ~10,000 chars), plus
 * owner-only Original viewing, deletion and "Import again".
 */
export class ImportsGroup extends HttpApiGroup.make("imports")
  .add(
    HttpApiEndpoint.post("requestOriginalPhotoUpload", "/photos/originals", {
      payload: OriginalPhotoUploadRequest,
      success: OriginalPhotoUpload,
      error: PhotoRefusedError,
    }),
  )
  .add(
    HttpApiEndpoint.post("confirmOriginalPhoto", "/photos/originals/:photoId/confirm", {
      params: { photoId: PhotoId },
      success: ConfirmedPhoto,
      error: PhotoNotUploadedError,
    }),
  )
  .add(
    HttpApiEndpoint.post("create", "/imports", {
      payload: CreateImportRequest,
      success: ImportView,
      error: [ImportInvalidInputError, PhotoNotUploadedError],
    }),
  )
  .add(HttpApiEndpoint.get("list", "/me/imports", { success: Schema.Array(ImportView) }))
  .add(
    HttpApiEndpoint.get("get", "/imports/:importId", {
      params: { importId: ImportId },
      success: ImportView,
      error: ImportNotAvailableError,
    }),
  )
  .add(
    HttpApiEndpoint.post("cancel", "/imports/:importId/cancel", {
      params: { importId: ImportId },
      success: ImportView,
      error: [ImportNotAvailableError, ImportCannotCancelError],
    }),
  )
  .add(
    HttpApiEndpoint.post("retry", "/imports/:importId/retry", {
      params: { importId: ImportId },
      success: ImportView,
      error: [ImportNotAvailableError, ImportCannotRetryError],
    }),
  )
  .add(
    HttpApiEndpoint.post("dismiss", "/imports/:importId/dismiss", {
      params: { importId: ImportId },
      error: [ImportNotAvailableError, ImportCannotRetryError],
    }),
  )
  .add(
    HttpApiEndpoint.post("typeItMyself", "/imports/:importId/type-it-myself", {
      params: { importId: ImportId },
      success: Recipe,
      error: [ImportNotAvailableError, ImportCannotRetryError],
    }),
  )
  .add(
    HttpApiEndpoint.get("getOriginal", "/originals/:originalId", {
      params: { originalId: OriginalId },
      success: Original,
      error: OriginalNotAvailableError,
    }),
  )
  .add(
    HttpApiEndpoint.get("originalPhoto", "/originals/:originalId/photos/:photoId", {
      params: { originalId: OriginalId, photoId: PhotoId },
      success: Schema.Void,
      error: OriginalNotAvailableError,
    }),
  )
  .add(
    HttpApiEndpoint.delete("deleteOriginal", "/originals/:originalId", {
      params: { originalId: OriginalId },
      error: OriginalNotAvailableError,
    }),
  )
  .add(
    HttpApiEndpoint.post("importAgain", "/originals/:originalId/import-again", {
      params: { originalId: OriginalId },
      success: ImportView,
      error: OriginalNotAvailableError,
    }),
  )
  .middleware(Authentication) {}

export const ExportRateLimitedError = ExportRateLimited.pipe(HttpApiSchema.status(429))
export const ExportNotAvailableError = ExportNotAvailable.pipe(HttpApiSchema.status(404))

export class DataExportsGroup extends HttpApiGroup.make("dataExports")
  .add(
    HttpApiEndpoint.post("request", "/me/data-exports", {
      success: DataExportView,
      error: ExportRateLimitedError,
    }),
  )
  .add(
    HttpApiEndpoint.get("list", "/me/data-exports", {
      success: Schema.Array(DataExportView),
    }),
  )
  .add(
    HttpApiEndpoint.get("download", "/me/data-exports/:exportId/download", {
      params: { exportId: DataExportId },
      success: Schema.Void,
      error: ExportNotAvailableError,
    }),
  )
  .middleware(AuthenticationAllowSuspended) {}

export class AccountRestoreGroup extends HttpApiGroup.make("accountRestore")
  .add(
    HttpApiEndpoint.post("restore", "/me/restore-account", {
      success: MemberProfile,
      error: MemberNotFoundError,
    }),
  )
  .middleware(AuthenticationAllowPendingDeletion) {}

export class QuickFiltersGroup extends HttpApiGroup.make("quickFilters")
  .add(HttpApiEndpoint.get("get", "/quick-filters", { success: QuickFiltersResponseSchema }))
  .add(
    HttpApiEndpoint.put("save", "/quick-filters", {
      payload: UpdateQuickFiltersRequest,
      success: QuickFiltersResponseSchema,
    }),
  )
  .add(HttpApiEndpoint.delete("reset", "/quick-filters", { success: QuickFiltersResponseSchema }))
  .middleware(Authentication) {}

export class Api extends HttpApi.make("recipe-dock")
  .add(SystemGroup)
  .add(MembersGroup)
  .add(RecipesGroup)
  .add(QuickFiltersGroup)
  .add(SearchGroup)
  .add(PhotosGroup)
  .add(GroupsGroup)
  .add(InvitesGroup)
  .add(PublicGroup)
  .add(EngagementGroup)
  .add(NotificationsGroup)
  .add(ModerationGroup)
  .add(ImportsGroup)
  .add(DataExportsGroup)
  .add(AccountRestoreGroup)
  .prefix("/api") {}
