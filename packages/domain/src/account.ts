/**
 * Account Deletion use cases:
 * - Starting Account Deletion (requires typing "delete"): immediately marks the
 *   account pending deletion (hiding all content via the same mechanism as
 *   Moderator hides), hands over Group Admin to the longest-standing member
 *   (with Notification) or deletes single-member Groups, purges Public teasers,
 *   and revokes all sessions.
 * - Restoring during the 30-day grace period: clears pending deletion, bringing
 *   everything back except Group Admin roles (and deleted single-member Groups).
 * - Daily cleanup after 30 days: erases Recipes + R2 objects, Originals + R2
 *   objects, Data Export ZIPs, Comments (placeholder where replied to), Likes,
 *   Favorites, Notifications, closed Reports; open Reports they made stay with
 *   reporter as null ("deleted Member"); Reports against their content close.
 */
import { Effect, Option } from "effect"

import {
  accountEraseAt,
  accountErasureDueBefore,
  matchesDeleteConfirmation,
} from "./account-limits.ts"
import type { GroupId } from "./group.ts"
import { originalPhotoKey } from "./imports.ts"
import {
  type AccountDeletionScheduled,
  DeleteConfirmationMismatch,
  type MemberId,
  MemberNotFound,
} from "./member.ts"
import {
  clearCommentNotifications,
  clearLiveGroupNotifications,
  notifyGroupAdmin,
  pruneInvisibleRecipeNotifications,
} from "./notifications.ts"
import { eraseCoverPhoto } from "./photos.ts"
import {
  DataExportStore,
  EngagementStore,
  GroupStore,
  ImportStore,
  MemberStore,
  type NotificationStore,
  now,
  PhotoStore,
  RecipeStore,
  ReportStore,
  TeaserCache,
} from "./ports.ts"
import type { Recipe } from "./recipe.ts"
import { withoutGroups } from "./recipe-access.ts"

/** Takes a Recipe out of a Group, retrying on version races. */
const takeRecipeOutOfGroup = (
  recipe: Recipe,
  groupId: GroupId,
): Effect.Effect<Recipe | null, never, RecipeStore> =>
  Effect.gen(function* () {
    if (!recipe.groupIds.includes(groupId)) return null
    const store = yield* RecipeStore
    const next: Recipe = {
      ...recipe,
      ...withoutGroups(recipe, [groupId]),
      version: recipe.version + 1,
    }
    if ((yield* store.update(next, recipe.version)) === "written") return next
    const latest = yield* store.find(recipe.id)
    return Option.isSome(latest) ? yield* takeRecipeOutOfGroup(latest.value, groupId) : null
  })

/** Deletes a Group that has no remaining members, making Group-only Recipes Private. */
const deleteEmptyGroup = Effect.fn(function* (groupId: GroupId) {
  const recipes = yield* (yield* RecipeStore).sharedTo(groupId, null)
  const updated = yield* Effect.forEach(recipes, (r) => takeRecipeOutOfGroup(r, groupId))
  yield* clearLiveGroupNotifications(groupId)
  yield* (yield* GroupStore).delete(groupId)
  yield* Effect.forEach(
    updated.filter((r): r is Recipe => r !== null),
    (r) => pruneInvisibleRecipeNotifications(r),
    { discard: true },
  )
})

/**
 * Hands over Group Admin to the longest-standing other member (with Notification)
 * for every Group `memberId` administers, or deletes the Group if no other
 * members exist.
 */
const handoverOrDeleteAdminGroups = Effect.fn(function* (memberId: MemberId) {
  const groupStore = yield* GroupStore
  const memberStore = yield* MemberStore
  const summaries = yield* groupStore.groupsOf(memberId)

  for (const summary of summaries) {
    if (summary.adminId !== memberId) continue
    const groupOpt = yield* groupStore.find(summary.id)
    if (Option.isNone(groupOpt) || groupOpt.value.adminId !== memberId) continue
    const group = groupOpt.value
    const members = yield* groupStore.members(group.id)
    const others = members.filter((m) => m.memberId !== memberId)

    if (others.length === 0) {
      yield* deleteEmptyGroup(group.id)
      continue
    }

    // Prefer longest-standing non-hidden member; fall back to longest-standing other member.
    const hidden = new Set(yield* memberStore.hiddenMemberIds(others.map((m) => m.memberId)))
    const successor = others.find((m) => !hidden.has(m.memberId)) ?? others[0]!
    const updated = { ...group, adminId: successor.memberId }
    yield* groupStore.update(updated)
    yield* notifyGroupAdmin(updated, successor.memberId, memberId)
  }
})

/**
 * Reads a Member's profile if they exist and are neither suspended nor
 * pending Account Deletion.
 */
export const viewMemberProfile = Effect.fn("viewMemberProfile")(function* (id: MemberId) {
  const members = yield* MemberStore
  const state = yield* members.accountState(id)
  if (state.suspendedAt !== null || state.deletionScheduledAt !== null) {
    return yield* new MemberNotFound({ id })
  }
  return yield* members.profile(id)
})

/**
 * Starts Account Deletion for `memberId`. Requires typing "delete".
 * Immediately hides all content, hands over Group Admin (or deletes empty
 * Groups), purges Public teasers, and revokes all sessions.
 */
export const requestAccountDeletion = Effect.fn("requestAccountDeletion")(function* (
  memberId: MemberId,
  confirmation: string,
) {
  if (!matchesDeleteConfirmation(confirmation)) {
    return yield* new DeleteConfirmationMismatch()
  }

  const memberStore = yield* MemberStore
  const state = yield* memberStore.accountState(memberId).pipe(Effect.orDie)
  if (state.deletionScheduledAt !== null) {
    yield* memberStore.revokeSessions(memberId)
    return {
      deletionScheduledAt: state.deletionScheduledAt,
      eraseAt: accountEraseAt(state.deletionScheduledAt),
    } satisfies AccountDeletionScheduled
  }

  const time = yield* now
  yield* memberStore.scheduleDeletion(memberId, time).pipe(Effect.orDie)
  yield* handoverOrDeleteAdminGroups(memberId)

  // Purge cached teasers for any Public Recipes owned by this Member.
  const allRecipes = yield* (yield* RecipeStore).listAllOwnedBy(memberId)
  const cache = yield* TeaserCache
  yield* Effect.forEach(
    allRecipes.filter((r) => r.state === "published" && r.visibility === "public"),
    (r) => cache.purgeTeaser(r.id),
    { concurrency: 10, discard: true },
  )

  yield* memberStore.revokeSessions(memberId)

  return {
    deletionScheduledAt: time,
    eraseAt: accountEraseAt(time),
  } satisfies AccountDeletionScheduled
})

/**
 * Restores an account during its 30-day Account Deletion grace period.
 * Brings everything back except Group Admin roles (and deleted single-member Groups).
 */
export const restoreAccount = Effect.fn("restoreAccount")(function* (memberId: MemberId) {
  const memberStore = yield* MemberStore
  const state = yield* memberStore.accountState(memberId)
  if (state.deletionScheduledAt === null) {
    return yield* memberStore.profile(memberId)
  }

  const time = yield* now
  if (time >= accountEraseAt(state.deletionScheduledAt)) {
    return yield* new MemberNotFound({ id: memberId })
  }

  yield* memberStore.cancelDeletion(memberId)
  return yield* memberStore.profile(memberId)
})

/**
 * Daily cleanup: permanently erases accounts whose 30-day Account Deletion
 * grace period (or 30-day suspension window) has elapsed.
 */
export const purgeExpiredAccounts = (
  limit: number,
): Effect.Effect<
  number,
  never,
  | MemberStore
  | RecipeStore
  | EngagementStore
  | GroupStore
  | ImportStore
  | DataExportStore
  | ReportStore
  | NotificationStore
  | PhotoStore
  | TeaserCache
> =>
  Effect.gen(function* () {
    const memberStore = yield* MemberStore
    const recipeStore = yield* RecipeStore
    const engagementStore = yield* EngagementStore
    const importStore = yield* ImportStore
    const exportStore = yield* DataExportStore
    const reportStore = yield* ReportStore
    const photoStore = yield* PhotoStore
    const teaserCache = yield* TeaserCache

    const time = yield* now
    const dueIds = yield* memberStore.listAccountsDueForErasure(
      accountErasureDueBefore(time),
      limit,
    )
    if (dueIds.length === 0) return 0

    for (const memberId of dueIds) {
      // 1. Hand over or delete any Groups still administered by this Member.
      yield* handoverOrDeleteAdminGroups(memberId)

      // 2. Erase all Recipes (all states) and their R2 Cover Photos + cached teasers.
      const recipes = yield* recipeStore.listAllOwnedBy(memberId)
      for (const recipe of recipes) {
        yield* teaserCache.purgeTeaser(recipe.id)
        if (recipe.coverPhotoId !== null) {
          yield* eraseCoverPhoto(memberId, recipe.coverPhotoId)
        }
        yield* photoStore.deleteRecipePhotos(recipe.id)
      }
      if (recipes.length > 0) {
        yield* recipeStore.erase(recipes.map((r) => r.id))
      }

      // 3. Remove R2 photos for all Originals owned by this Member.
      const originals = yield* importStore.listOriginalsByOwner(memberId)
      const originalKeys = originals.flatMap((orig) =>
        orig.photoIds.map((photoId) => originalPhotoKey(memberId, photoId)),
      )
      if (originalKeys.length > 0) {
        yield* photoStore.remove(originalKeys)
      }

      // 4. Remove R2 ZIPs for all Data Exports owned by this Member.
      const exports = yield* exportStore.listFor(memberId)
      const exportKeys = exports.flatMap((exp) => (exp.r2Key === null ? [] : [exp.r2Key]))
      if (exportKeys.length > 0) {
        yield* photoStore.remove(exportKeys)
      }

      // 5. Handle remaining Comments (on other Members' Recipes):
      //    - Close any open Reports against them.
      //    - Turn top-level Comments with replies into placeholders (authorId = null, deletedAt = time).
      //    - Delete replies and top-level Comments without replies.
      const comments = yield* engagementStore.commentsByAuthor(memberId)
      for (const c of comments) {
        const targetReports = yield* reportStore.findByTarget("comment", c.id)
        for (const r of targetReports) {
          if (r.status === "open") {
            yield* reportStore.update({
              ...r,
              status: "dismissed",
              resolvedAt: time,
              resolutionReason: "Author account deleted",
            })
          }
        }
        yield* clearCommentNotifications(c.id)
        if (c.parentId === null && (yield* engagementStore.hasReplies(c.id))) {
          yield* engagementStore.updateComment({
            ...c,
            authorId: null,
            text: "",
            deletedAt: c.deletedAt ?? time,
            editedAt: null,
            moderatorHiddenAt: null,
            moderatorHideReason: null,
          })
        } else {
          yield* engagementStore.deleteCommentHard(c.id)
        }
      }

      // 6. Delete closed Reports filed by this Member. Open Reports stay, and
      //    their `reporter_id` becomes NULL ("deleted Member") when `user` is erased.
      yield* reportStore.deleteClosedByReporter(memberId)

      // 7. Delete the `user` row (cascades profile, sessions, likes, favorites,
      //    notifications, group memberships, originals, imports, data exports).
      yield* memberStore.eraseMember(memberId)
    }

    return dueIds.length
  }).pipe(Effect.withSpan("purgeExpiredAccounts"))
