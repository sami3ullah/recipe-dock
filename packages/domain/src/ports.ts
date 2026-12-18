import type { Effect, Option } from "effect"
import { Clock, Context } from "effect"

import type {
  MemberAccountState,
  MemberId,
  MemberNotFound,
  MemberProfile,
  NotSignedIn,
  ProfileChanges,
} from "./member.ts"
import type { Comment, CommentId } from "./comment.ts"
import type { DataExport, DataExportId } from "./data-export.ts"
import type { Group, GroupId, GroupSummary, Membership } from "./group.ts"
import type { GroupLimit } from "./group-limits.ts"
import type {
  AiBudgetExhausted,
  AiReadFailed,
  ImportId,
  Original,
  OriginalId,
  RecipeImport,
} from "./import.ts"
import type { Notification, NotificationId, NotificationKind } from "./notification.ts"
import type {
  FilteredRecipesResponse,
  QuickFiltersResponse,
  RecipeFilterScope,
} from "./quick-filters.ts"
import type { Recipe, RecipeId, RecipePage, RecipeSummary, Sharing, Tag } from "./recipe.ts"
import type { FilterState, QuickFilterInput } from "./recipe-filters.ts"
import type { TotalTimeRange } from "./recipe-total-time.ts"
import type { Report, ReportId, ReportTargetKind } from "./report.ts"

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
    /** The profiles of those of `ids` who still exist, in no particular order. */
    readonly profiles: (ids: ReadonlyArray<MemberId>) => Effect.Effect<ReadonlyArray<MemberProfile>>
    /** Applies a Member's own changes. A display name set here outlives every Google sign-in. */
    readonly updateProfile: (
      id: MemberId,
      changes: ProfileChanges,
    ) => Effect.Effect<MemberProfile, MemberNotFound>
    /** Private moderation/suspension state of a Member; never exposed on MemberProfile. */
    readonly accountState: (id: MemberId) => Effect.Effect<MemberAccountState, MemberNotFound>
    /** The subset of `ids` whose accounts are currently suspended. */
    readonly suspendedIds: (ids: ReadonlyArray<MemberId>) => Effect.Effect<ReadonlyArray<MemberId>>
    /** The subset of `ids` whose content is hidden (suspended OR in Account Deletion grace period). */
    readonly hiddenMemberIds: (
      ids: ReadonlyArray<MemberId>,
    ) => Effect.Effect<ReadonlyArray<MemberId>>
    /** Marks a Member as suspended with `reason` at `at`. */
    readonly suspend: (
      id: MemberId,
      reason: string,
      at: number,
    ) => Effect.Effect<void, MemberNotFound>
    /** Marks a Member as pending Account Deletion at `at`. */
    readonly scheduleDeletion: (id: MemberId, at: number) => Effect.Effect<void, MemberNotFound>
    /** Cancels Account Deletion during the 30-day grace period. */
    readonly cancelDeletion: (id: MemberId) => Effect.Effect<void, MemberNotFound>
    /** Ends every active session of `id` across all devices. */
    readonly revokeSessions: (id: MemberId) => Effect.Effect<void>
    /** Up to `limit` Members whose deletion grace period or suspension expired at or before `dueBeforeMs`. */
    readonly listAccountsDueForErasure: (
      dueBeforeMs: number,
      limit: number,
    ) => Effect.Effect<ReadonlyArray<MemberId>>
    /** Permanently deletes the Member's `user` row (cascading owned rows). */
    readonly eraseMember: (id: MemberId) => Effect.Effect<void>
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
      page: {
        readonly cursor: string | null
        readonly limit: number
        readonly totalTime?: TotalTimeRange | null
      },
    ) => Effect.Effect<RecipePage>
    /**
     * Published, non-Deleted, non-Moderator-hidden Recipes owned by `ownerId`
     * that `viewerId` may see (own, shared Groups, or Public), most recently
     * edited first.
     */
    readonly listVisibleByOwner: (
      ownerId: MemberId,
      viewerId: MemberId,
      page: {
        readonly cursor: string | null
        readonly limit: number
        readonly totalTime?: TotalTimeRange | null
      },
    ) => Effect.Effect<RecipePage>
    /** Every Recipe owned by `ownerId`, including Drafts and Recently deleted. */
    readonly listAllOwnedBy: (ownerId: MemberId) => Effect.Effect<ReadonlyArray<Recipe>>
    /** Every Tag on the owner's own Recipes, Drafts included, each once. */
    readonly tagsUsedBy: (ownerId: MemberId) => Effect.Effect<ReadonlyArray<Tag>>
    /**
     * The Public Feed: Published, Public, non-Deleted Recipes, ordered by
     * `firstPublicAt` descending (newest to become Public first).
     */
    readonly listPublic: (page: {
      readonly cursor: string | null
      readonly limit: number
      readonly totalTime?: TotalTimeRange | null
    }) => Effect.Effect<{
      readonly entries: ReadonlyArray<{
        readonly recipe: RecipeSummary
        readonly firstPublicAt: number
      }>
      readonly nextCursor: string | null
    }>
    /** Every Published, Public, non-Deleted Recipe's id and timestamps, for `/sitemap.xml`. */
    readonly listPublicSitemap: () => Effect.Effect<
      ReadonlyArray<{
        readonly id: RecipeId
        readonly updatedAt: number
        readonly firstPublicAt: number
      }>
    >
    /**
     * The Recipes `member` may see (as `recipeAccess` decides), whose title
     * contains `query` (any case), most recently edited first. Offered by
     * "Link a recipe".
     */
    readonly listLinkable: (
      member: MemberId,
      page: { readonly query: string; readonly cursor: string | null; readonly limit: number },
    ) => Effect.Effect<RecipePage>
    /** The Visibility and Groups of the owner's most recently published Recipe, if any. */
    readonly lastUsedSharing: (ownerId: MemberId) => Effect.Effect<Sharing | null>
    /**
     * A Group Page: the Published Recipes shared to the Group (excluding
     * Deleted Recipes), newest shared first. A Recipe keeps its `sharedAt`
     * for as long as it stays in the Group.
     */
    readonly listSharedTo: (
      groupId: GroupId,
      page: {
        readonly cursor: string | null
        readonly limit: number
        readonly totalTime?: TotalTimeRange | null
      },
    ) => Effect.Effect<{
      readonly entries: ReadonlyArray<{ readonly recipe: RecipeSummary; readonly sharedAt: number }>
      readonly nextCursor: string | null
    }>
    /** Every Recipe shared to the Group, Drafts and Deleted included, optionally only `ownerId`'s. */
    readonly sharedTo: (
      groupId: GroupId,
      ownerId: MemberId | null,
    ) => Effect.Effect<ReadonlyArray<Recipe>>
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
    /**
     * FTS5 search over Published Recipes `member` can see, ranked own > Group
     * > Public, title matches first within each tier, then newest.
     */
    readonly search: (
      member: MemberId,
      options: {
        readonly query: string
        readonly groupId: GroupId | null
        readonly totalTime: TotalTimeRange | null
        readonly cursor: string | null
        readonly limit: number
      },
    ) => Effect.Effect<{
      readonly recipes: ReadonlyArray<RecipeSummary>
      readonly totalCount: number
      readonly nextCursor: string | null
    }>
    /** Live suggestions for the search screen and desktop dropdown. */
    readonly searchSuggestions: (
      member: MemberId,
      options: {
        readonly query: string
        readonly groupId: GroupId | null
        readonly totalTime: TotalTimeRange | null
      },
    ) => Effect.Effect<{
      readonly count: number
      readonly recipes: ReadonlyArray<RecipeSummary>
      readonly tags: ReadonlyArray<string>
      readonly ingredients: ReadonlyArray<string>
      readonly peopleIds: ReadonlyArray<MemberId>
    }>
    /**
     * Structured filtering over all Recipes `member` has access to (authored +
     * shared via Groups), with OR within each facet group, AND across groups,
     * AND with search, pagination, and disjunctive available facet options.
     */
    readonly listAccessibleFiltered: (
      member: MemberId,
      filters: FilterState,
      pagination: { readonly page: number; readonly pageSize: number },
      scope?: RecipeFilterScope,
    ) => Effect.Effect<FilteredRecipesResponse>
  }
>()("recipe-dock/RecipeStore") {}

/** Per-Member pinned Quick Filters persisted across devices. */
export class QuickFilterStore extends Context.Service<
  QuickFilterStore,
  {
    readonly get: (member: MemberId) => Effect.Effect<QuickFiltersResponse>
    readonly save: (
      member: MemberId,
      items: ReadonlyArray<QuickFilterInput>,
    ) => Effect.Effect<QuickFiltersResponse>
    readonly reset: (member: MemberId) => Effect.Effect<QuickFiltersResponse>
  }
>()("recipe-dock/QuickFilterStore") {}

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
    /** Public Like and Comment counts for a Recipe (used by the logged-out teaser). */
    readonly counts: (
      recipe: RecipeId,
    ) => Effect.Effect<{ readonly likeCount: number; readonly commentCount: number }>
    /** Idempotent: a second Like keeps the first. Returns true when newly liked. */
    readonly like: (member: MemberId, recipe: RecipeId, at: number) => Effect.Effect<boolean>
    readonly unlike: (member: MemberId, recipe: RecipeId) => Effect.Effect<void>
    /** Everyone who liked the Recipe, most recent Like first. */
    readonly likers: (recipe: RecipeId) => Effect.Effect<ReadonlyArray<MemberId>>
    /** Idempotent: a second Favorite keeps the first one's time. */
    readonly favorite: (member: MemberId, recipe: RecipeId, at: number) => Effect.Effect<void>
    readonly unfavorite: (member: MemberId, recipe: RecipeId) => Effect.Effect<void>
    /** The Member's Favorites, most recently favorited first, whether or not they can still see them. */
    readonly favoritesOf: (
      member: MemberId,
      page: {
        readonly cursor: string | null
        readonly limit: number
        readonly totalTime?: TotalTimeRange | null
      },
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
    /** Every Comment authored by `author`, oldest first. */
    readonly commentsByAuthor: (author: MemberId) => Effect.Effect<ReadonlyArray<Comment>>
    /** True when `commentId` has at least one non-deleted reply. */
    readonly hasReplies: (commentId: CommentId) => Effect.Effect<boolean>
    /** Permanently deletes a Comment row (used during Account Erasure). */
    readonly deleteCommentHard: (commentId: CommentId) => Effect.Effect<void>
    /** Every Like by `member`, newest first. */
    readonly likesByMember: (
      member: MemberId,
    ) => Effect.Effect<ReadonlyArray<{ readonly recipeId: RecipeId; readonly likedAt: number }>>
    /** Every Favorite by `member`, newest first. */
    readonly favoritesByMember: (
      member: MemberId,
    ) => Effect.Effect<ReadonlyArray<{ readonly recipeId: RecipeId; readonly favoritedAt: number }>>
  }
>()("recipe-dock/EngagementStore") {}

/** Where the browser PUTs a file, and the headers it must send. */
export interface PhotoUploadTarget {
  readonly url: string
  readonly headers: Readonly<Record<string, string>>
}

export interface StoredPhoto {
  readonly contentType: string
  readonly size: number
}

/**
 * Photo storage. Implemented on R2: uploads go straight from the browser to
 * R2 with presigned URLs, never through the Worker.
 */
export class PhotoStore extends Context.Service<
  PhotoStore,
  {
    /** A presigned upload for `key` that only accepts exactly this type and size. */
    readonly uploadTarget: (key: string, file: StoredPhoto) => Effect.Effect<PhotoUploadTarget>
    readonly stat: (key: string) => Effect.Effect<Option.Option<StoredPhoto>>
    readonly read: (
      key: string,
    ) => Effect.Effect<Option.Option<StoredPhoto & { readonly body: ReadableStream<Uint8Array> }>>
    readonly put: (key: string, body: Uint8Array, contentType: string) => Effect.Effect<void>
    readonly remove: (keys: ReadonlyArray<string>) => Effect.Effect<void>
    /**
     * Deletes every photo object stored under a Recipe's prefix. Deleting what
     * isn't there is not an error.
     */
    readonly deleteRecipePhotos: (id: RecipeId) => Effect.Effect<void>
  }
>()("recipe-dock/PhotoStore") {}

/**
 * Reads and writes Groups and their memberships. Implemented with Drizzle on
 * D1. Group rules live in the use cases in `groups.ts`; the store only
 * persists, but checks the membership limits it is given in the same write
 * that adds a member, so two joins can never both slip past a limit.
 */
export class GroupStore extends Context.Service<
  GroupStore,
  {
    /** Stores a new Group with its Group Admin as its first member. */
    readonly insert: (group: Group, admin: Membership) => Effect.Effect<void>
    readonly find: (id: GroupId) => Effect.Effect<Option.Option<Group>>
    readonly findByInvite: (inviteToken: string) => Effect.Effect<Option.Option<Group>>
    /** Writes the name, description, Group Admin and invite token. */
    readonly update: (group: Group) => Effect.Effect<void>
    /** Deletes the Group and every membership in it. */
    readonly delete: (id: GroupId) => Effect.Effect<void>
    /** The Group's members, longest-standing first. */
    readonly members: (id: GroupId) => Effect.Effect<ReadonlyArray<Membership>>
    /**
     * Adds a member unless they already are one, the Group has
     * `limits.members` members, or the Member is already in
     * `limits.groupsPerMember` Groups. Checked in the same write.
     */
    readonly addMember: (
      id: GroupId,
      membership: Membership,
      limits: { readonly members: number; readonly groupsPerMember: number },
    ) => Effect.Effect<"added" | "alreadyMember" | Exclude<GroupLimit, "adminOf">>
    readonly removeMember: (id: GroupId, memberId: MemberId) => Effect.Effect<void>
    /** The Groups a Member is in, newest joined first. */
    readonly groupsOf: (memberId: MemberId) => Effect.Effect<ReadonlyArray<GroupSummary>>
    /** How many Groups a Member is Group Admin of. */
    readonly adminCount: (memberId: MemberId) => Effect.Effect<number>
  }
>()("recipe-dock/GroupStore") {}
/**
 * Edge cache for logged-out Public Recipe teasers. Implemented on
 * Cloudflare's Cache API (`caches.default`); domain use cases purge a
 * Recipe's teaser the instant it stops being Public or changes.
 */
export class TeaserCache extends Context.Service<
  TeaserCache,
  {
    readonly purgeTeaser: (id: RecipeId) => Effect.Effect<void>
  }
>()("recipe-dock/TeaserCache") {}

/**
 * Reads and writes Notifications. Implemented with Drizzle on D1. Rules
 * (who is notified, self-action suppression, visibility checks, retention)
 * live in `notifications.ts`; the store only persists and enforces
 * per-recipient event de-duplication.
 */
export class NotificationStore extends Context.Service<
  NotificationStore,
  {
    /** Stores a Notification unless `(recipientId, eventKey)` already exists. */
    readonly insertIfNew: (notification: Notification) => Effect.Effect<void>
    /**
     * Collapses a Like into the recipient's single `recipe_liked` Notification
     * for `recipeId`, putting `actorId` first, marking it unread and bumping
     * its time to `at`.
     */
    readonly upsertCollapsedLike: (input: {
      readonly id: NotificationId
      readonly recipientId: MemberId
      readonly actorId: MemberId
      readonly recipeId: RecipeId
      readonly recipeTitle: string
      readonly at: number
    }) => Effect.Effect<void>
    /** Replaces the actor list of an existing collapsed Like Notification, deleting it if empty. */
    readonly syncLikeActors: (
      recipientId: MemberId,
      recipeId: RecipeId,
      actorIds: ReadonlyArray<MemberId>,
    ) => Effect.Effect<void>
    /** The recipient's Notifications, newest bumped first. */
    readonly listFor: (
      recipientId: MemberId,
      page: { readonly cursor: string | null; readonly limit: number },
    ) => Effect.Effect<{
      readonly notifications: ReadonlyArray<Notification>
      readonly nextCursor: string | null
    }>
    /** Number of unread Notifications for `recipientId`. */
    readonly unreadCount: (recipientId: MemberId) => Effect.Effect<number>
    /** Marks every unread Notification of `recipientId` as read at `at`. */
    readonly markAllRead: (recipientId: MemberId, at: number) => Effect.Effect<void>
    /** Marks one Notification of `recipientId` as read at `at`. */
    readonly markRead: (
      recipientId: MemberId,
      id: NotificationId,
      at: number,
    ) => Effect.Effect<void>
    /** Every Notification pointing to `recipeId`. */
    readonly listForRecipe: (recipeId: RecipeId) => Effect.Effect<ReadonlyArray<Notification>>
    /** Every Notification of `recipientId` that points to a Recipe. */
    readonly listForMemberWithRecipe: (
      recipientId: MemberId,
    ) => Effect.Effect<ReadonlyArray<Notification>>
    /** Deletes the named Notifications. */
    readonly deleteByIds: (ids: ReadonlyArray<NotificationId>) => Effect.Effect<void>
    /** Deletes every Notification pointing to `commentId`. */
    readonly deleteForComment: (commentId: CommentId) => Effect.Effect<void>
    /** Deletes Notifications pointing to `recipeId` (all kinds, or only `kinds`). */
    readonly deleteForRecipe: (
      recipeId: RecipeId,
      kinds?: ReadonlyArray<NotificationKind>,
    ) => Effect.Effect<void>
    /** Deletes Notifications pointing to `groupId` of the given `kinds`, optionally for one recipient. */
    readonly deleteForGroup: (
      groupId: GroupId,
      kinds: ReadonlyArray<NotificationKind>,
      recipientId?: MemberId,
    ) => Effect.Effect<void>
    /** Deletes up to `limit` Notifications bumped at or before `beforeMs`, returning how many were erased. */
    readonly deleteExpiredBefore: (beforeMs: number, limit: number) => Effect.Effect<number>
  }
>()("recipe-dock/NotificationStore") {}

/**
 * Reads and writes Reports. Implemented with Drizzle on D1. Enforces at most
 * one Report per (reporter, target) pair.
 */
export class ReportStore extends Context.Service<
  ReportStore,
  {
    readonly insert: (report: Report) => Effect.Effect<"inserted" | "duplicate">
    readonly find: (id: ReportId) => Effect.Effect<Option.Option<Report>>
    /** Reports for the Moderator queue: `"open"` or `"all"`, open first then newest. */
    readonly list: (status: "open" | "all") => Effect.Effect<ReadonlyArray<Report>>
    /** Every Report targeting `(targetKind, targetId)`. */
    readonly findByTarget: (
      targetKind: ReportTargetKind,
      targetId: string,
    ) => Effect.Effect<ReadonlyArray<Report>>
    readonly update: (report: Report) => Effect.Effect<void>
    /** Deletes all non-open (closed) Reports filed by `reporterId`. Open Reports stay. */
    readonly deleteClosedByReporter: (reporterId: MemberId) => Effect.Effect<void>
  }
>()("recipe-dock/ReportStore") {}

/**
 * Reads and writes Originals and Imports. Implemented with Drizzle on D1.
 */
export class ImportStore extends Context.Service<
  ImportStore,
  {
    readonly insertOriginal: (original: Original) => Effect.Effect<void>
    readonly findOriginal: (id: OriginalId) => Effect.Effect<Option.Option<Original>>
    readonly deleteOriginal: (id: OriginalId) => Effect.Effect<void>
    /** Clears `original_id` on every Recipe pointing to `originalId`. */
    readonly clearOriginalFromRecipes: (originalId: OriginalId) => Effect.Effect<void>
    readonly insertImport: (recipeImport: RecipeImport) => Effect.Effect<void>
    readonly findImport: (id: ImportId) => Effect.Effect<Option.Option<RecipeImport>>
    readonly updateImport: (recipeImport: RecipeImport) => Effect.Effect<void>
    /** Atomically cancels an Import only if its status is still `queued`. */
    readonly cancelIfQueued: (id: ImportId, updatedAt: number) => Effect.Effect<boolean>
    /** The Member's active / non-done Imports (queued, running, waiting_for_budget, failed, not_a_recipe), newest first. */
    readonly listActiveFor: (ownerId: MemberId) => Effect.Effect<ReadonlyArray<RecipeImport>>
    /** Imports in `waiting_for_budget` whose `retryAfter <= nowMs`. */
    readonly listDueBudgetImports: (
      nowMs: number,
      limit: number,
    ) => Effect.Effect<ReadonlyArray<ImportId>>
    /** Originals referenced by no Recipe and no non-terminal Import, for daily cleanup. */
    readonly findOrphanedOriginals: (limit: number) => Effect.Effect<ReadonlyArray<Original>>
    /** True when any Recipe or non-terminal Import still references `originalId`. */
    readonly isOriginalReferenced: (originalId: OriginalId) => Effect.Effect<boolean>
    /** Every Original owned by `ownerId`, oldest first. */
    readonly listOriginalsByOwner: (ownerId: MemberId) => Effect.Effect<ReadonlyArray<Original>>
  }
>()("recipe-dock/ImportStore") {}

/** Enqueues background Import work onto Cloudflare Queues. */
export class ImportQueue extends Context.Service<
  ImportQueue,
  {
    readonly enqueue: (importId: ImportId, delaySeconds?: number) => Effect.Effect<void>
  }
>()("recipe-dock/ImportQueue") {}

/** Reads and writes Data Export jobs. Implemented with Drizzle on D1. */
export class DataExportStore extends Context.Service<
  DataExportStore,
  {
    readonly insert: (record: DataExport) => Effect.Effect<void>
    readonly find: (id: DataExportId) => Effect.Effect<Option.Option<DataExport>>
    readonly latestFor: (ownerId: MemberId) => Effect.Effect<Option.Option<DataExport>>
    readonly listFor: (ownerId: MemberId) => Effect.Effect<ReadonlyArray<DataExport>>
    readonly update: (record: DataExport) => Effect.Effect<void>
    /** Ready exports whose `expiresAt <= nowMs`, up to `limit`. */
    readonly listExpiredBefore: (
      nowMs: number,
      limit: number,
    ) => Effect.Effect<ReadonlyArray<DataExport>>
  }
>()("recipe-dock/DataExportStore") {}

/** Enqueues background Data Export jobs onto Cloudflare Queues. */
export class DataExportQueue extends Context.Service<
  DataExportQueue,
  {
    readonly enqueue: (exportId: DataExportId) => Effect.Effect<void>
  }
>()("recipe-dock/DataExportQueue") {}

export type AiReadInput =
  | { readonly kind: "text"; readonly text: string }
  | {
      readonly kind: "photos"
      readonly photos: ReadonlyArray<{ readonly contentType: string; readonly bytes: Uint8Array }>
    }

/**
 * Reads a recipe from photos or text and returns raw JSON matching the
 * Draft schema. Implemented with Workers AI Gemma 4 26B (reasoning off);
 * tests swap in a scripted fake.
 */
export class AiReader extends Context.Service<
  AiReader,
  {
    readonly read: (input: AiReadInput) => Effect.Effect<string, AiBudgetExhausted | AiReadFailed>
  }
>()("recipe-dock/AiReader") {}

/**
 * The Clock port. Every time-based rule reads time through Effect's `Clock`
 * (a `Context.Reference` with a live default), never `Date.now()`, so tests
 * can provide a controllable clock. Use `now` rather than reaching for Date.
 */
export const now: Effect.Effect<number> = Clock.currentTimeMillis
