/**
 * Report and moderation use cases. Members report Public Recipes or Comments
 * on them; reporting never hides anything automatically. Moderators (role set
 * outside the app) review Reports in a queue, dismiss them, hide content with
 * a reason, restore it, or suspend an account.
 */
import { Effect, Option } from "effect"

import { CommentId } from "./comment.ts"
import { CommentNotAvailable } from "./comments.ts"
import { engageableRecipe } from "./engagement.ts"
import type { MemberId, MemberProfile } from "./member.ts"
import {
  clearCommentNotifications,
  notifyCommentModerated,
  notifyRecipeModerated,
  notifyReportOutcome,
  pruneInvisibleRecipeNotifications,
} from "./notifications.ts"
import {
  EngagementStore,
  MemberStore,
  now,
  RecipeStore,
  ReportStore,
  TeaserCache,
} from "./ports.ts"
import type { Recipe, RecipeId } from "./recipe.ts"
import { recipeAccess } from "./recipe-access.ts"
import { groupIdsOf, isOwnerSuspended, RecipeNotAvailable } from "./recipes.ts"
import type { NewReport, Report, ReportQueueItem, SuspensionRecord } from "./report.ts"
import {
  AlreadyReported,
  CannotReportOwnContent,
  CannotReportTarget,
  CannotSuspendSelf,
  NotModerator,
  ReportAlreadyResolved,
  ReportId,
  ReportNotFound,
} from "./report.ts"
import { suspensionRemoveAt } from "./report-limits.ts"

const cleanDetails = (details: string | null | undefined) => {
  if (details === undefined || details === null) return null
  const trimmed = details.trim()
  return trimmed === "" ? null : trimmed
}

const requireModerator = Effect.fn(function* (memberId: MemberId) {
  const state = yield* (yield* MemberStore).accountState(memberId).pipe(Effect.orDie)
  if (!state.isModerator) return yield* new NotModerator()
  return undefined
})

/** Whether the signed-in Member has the Moderator role. Never shown on MemberProfile. */
export const moderationStatus = Effect.fn("moderationStatus")(function* (memberId: MemberId) {
  const state = yield* (yield* MemberStore).accountState(memberId).pipe(Effect.orDie)
  return { isModerator: state.isModerator }
})

/** Reports a Public Recipe. Never hides anything automatically. Once per Member per Recipe. */
export const reportRecipe = Effect.fn("reportRecipe")(function* (
  reporter: MemberId,
  recipeId: RecipeId,
  input: NewReport,
) {
  const recipes = yield* RecipeStore
  const found = yield* recipes.find(recipeId)
  if (Option.isNone(found)) return yield* new RecipeNotAvailable()
  const recipe = found.value
  const viewerGroupIds = yield* groupIdsOf(reporter)
  const ownerSuspended =
    reporter === recipe.ownerId ? false : yield* isOwnerSuspended(recipe.ownerId)
  if (recipeAccess(reporter, { ...recipe, ownerSuspended }, viewerGroupIds) !== "full") {
    return yield* new RecipeNotAvailable()
  }
  if (recipe.ownerId === reporter) return yield* new CannotReportOwnContent()
  if (recipe.state !== "published" || recipe.visibility !== "public") {
    return yield* new CannotReportTarget()
  }

  const time = yield* now
  const report: Report = {
    id: ReportId.make(crypto.randomUUID()),
    reporterId: reporter,
    targetKind: "recipe",
    targetId: recipe.id,
    recipeId: recipe.id,
    reason: input.reason,
    details: cleanDetails(input.details),
    status: "open",
    createdAt: time,
    resolvedAt: null,
    resolvedBy: null,
    resolutionReason: null,
  }
  const result = yield* (yield* ReportStore).insert(report)
  if (result === "duplicate") return yield* new AlreadyReported()
  return report
})

/** Reports a Comment on a Public Recipe. Never hides anything automatically. Once per Member per Comment. */
export const reportComment = Effect.fn("reportComment")(function* (
  reporter: MemberId,
  commentId: CommentId,
  input: NewReport,
) {
  const engagement = yield* EngagementStore
  const found = yield* engagement.findComment(commentId)
  if (
    Option.isNone(found) ||
    found.value.deletedAt !== null ||
    found.value.moderatorHiddenAt !== null
  ) {
    return yield* new CommentNotAvailable()
  }
  const comment = found.value
  const recipe = yield* engageableRecipe(reporter, comment.recipeId)
  if (comment.authorId === reporter) return yield* new CannotReportOwnContent()
  if (recipe.visibility !== "public") return yield* new CannotReportTarget()

  const time = yield* now
  const report: Report = {
    id: ReportId.make(crypto.randomUUID()),
    reporterId: reporter,
    targetKind: "comment",
    targetId: comment.id,
    recipeId: recipe.id,
    reason: input.reason,
    details: cleanDetails(input.details),
    status: "open",
    createdAt: time,
    resolvedAt: null,
    resolvedBy: null,
    resolutionReason: null,
  }
  const result = yield* (yield* ReportStore).insert(report)
  if (result === "duplicate") return yield* new AlreadyReported()
  return report
})

/** The Moderator queue: open Reports (or all, so Moderators can restore hidden content). */
export const moderationQueue = Effect.fn("moderationQueue")(function* (
  moderatorId: MemberId,
  status: "open" | "all",
) {
  yield* requireModerator(moderatorId)
  const reports = yield* (yield* ReportStore).list(status)
  if (reports.length === 0) return [] as ReadonlyArray<ReportQueueItem>

  const recipesStore = yield* RecipeStore
  const engagement = yield* EngagementStore
  const members = yield* MemberStore

  const recipeIds = [...new Set(reports.map(({ recipeId }) => recipeId))]
  const foundRecipes = yield* recipesStore.findMany(recipeIds)
  const recipeById = new Map(foundRecipes.map((r) => [r.id, r]))

  const commentIds = [
    ...new Set(
      reports
        .filter(({ targetKind }) => targetKind === "comment")
        .map(({ targetId }) => CommentId.make(targetId)),
    ),
  ]
  const foundComments = yield* Effect.forEach(commentIds, (id) => engagement.findComment(id), {
    concurrency: "unbounded",
  })
  const commentById = new Map(
    foundComments.filter(Option.isSome).map(({ value }) => [value.id, value]),
  )

  const memberIds = new Set<MemberId>()
  for (const r of reports) {
    if (r.reporterId !== null) memberIds.add(r.reporterId)
    const recipe = recipeById.get(r.recipeId)
    if (r.targetKind === "recipe" && recipe !== undefined) {
      memberIds.add(recipe.ownerId)
    } else if (r.targetKind === "comment") {
      const c = commentById.get(CommentId.make(r.targetId))
      if (c !== undefined && c.authorId !== null) memberIds.add(c.authorId)
    }
  }
  const allMemberIds = [...memberIds]
  const [profiles, suspended] = yield* Effect.all([
    members.profiles(allMemberIds),
    members.suspendedIds(allMemberIds),
  ])
  const profileById = new Map<MemberId, MemberProfile>(profiles.map((p) => [p.id, p]))
  const suspendedSet = new Set(suspended)

  return reports.map((report): ReportQueueItem => {
    const recipe = recipeById.get(report.recipeId)
    const comment =
      report.targetKind === "comment" ? commentById.get(CommentId.make(report.targetId)) : undefined
    const authorId =
      report.targetKind === "recipe" ? recipe?.ownerId : (comment?.authorId ?? undefined)
    const targetCurrentlyHidden =
      report.targetKind === "recipe"
        ? (recipe?.moderatorHiddenAt ?? null) !== null
        : (comment?.moderatorHiddenAt ?? null) !== null
    const targetHideReason =
      report.targetKind === "recipe"
        ? (recipe?.moderatorHideReason ?? null)
        : (comment?.moderatorHideReason ?? null)
    return {
      report,
      reporter: report.reporterId === null ? null : (profileById.get(report.reporterId) ?? null),
      targetAuthor: authorId === undefined ? null : (profileById.get(authorId) ?? null),
      targetAuthorSuspended: authorId === undefined ? false : suspendedSet.has(authorId),
      recipeTitle: recipe?.title ?? null,
      commentText: comment?.text ?? null,
      targetCurrentlyHidden,
      targetHideReason,
    }
  })
})

/** Dismisses an open Report. Notifies the reporter only; the author is never notified. */
export const dismissReport = Effect.fn("dismissReport")(function* (
  moderatorId: MemberId,
  reportId: ReportId,
) {
  yield* requireModerator(moderatorId)
  const store = yield* ReportStore
  const found = yield* store.find(reportId)
  if (Option.isNone(found)) return yield* new ReportNotFound({ id: reportId })
  const report = found.value
  if (report.status !== "open") return yield* new ReportAlreadyResolved()

  const time = yield* now
  const updated: Report = {
    ...report,
    status: "dismissed",
    resolvedAt: time,
    resolvedBy: moderatorId,
    resolutionReason: null,
  }
  yield* store.update(updated)
  if (report.reporterId !== null) {
    yield* notifyReportOutcome(report.reporterId, report.id, "dismissed")
  }
  return updated
})

/** Writes a Moderator hide/restore change to a Recipe, retrying once on a version race. */
const updateRecipeModeration = Effect.fn(function* (
  recipeId: RecipeId,
  patch: { readonly moderatorHiddenAt: number | null; readonly moderatorHideReason: string | null },
) {
  const store = yield* RecipeStore
  for (let attempt = 0; attempt < 3; attempt++) {
    const found = yield* store.find(recipeId)
    if (Option.isNone(found)) return null as Recipe | null
    const next: Recipe = {
      ...found.value,
      ...patch,
      version: found.value.version + 1,
    }
    if ((yield* store.update(next, found.value.version)) === "written") return next
  }
  return null as Recipe | null
})

/**
 * Hides the reported Recipe or Comment with a reason. Marks all open Reports
 * on that target as hidden, notifies reporters of the outcome, and notifies
 * the content's author without naming any reporter.
 */
export const hideReportedContent = Effect.fn("hideReportedContent")(function* (
  moderatorId: MemberId,
  reportId: ReportId,
  reason: string,
) {
  yield* requireModerator(moderatorId)
  const store = yield* ReportStore
  const found = yield* store.find(reportId)
  if (Option.isNone(found)) return yield* new ReportNotFound({ id: reportId })
  const report = found.value
  const time = yield* now

  if (report.targetKind === "recipe") {
    const hidden = yield* updateRecipeModeration(report.recipeId, {
      moderatorHiddenAt: time,
      moderatorHideReason: reason,
    })
    if (hidden !== null) {
      yield* (yield* TeaserCache).purgeTeaser(hidden.id)
      yield* pruneInvisibleRecipeNotifications(hidden)
      yield* notifyRecipeModerated(hidden, "hidden", time)
    }
  } else {
    const engagement = yield* EngagementStore
    const commentOpt = yield* engagement.findComment(CommentId.make(report.targetId))
    if (Option.isSome(commentOpt)) {
      const comment = commentOpt.value
      yield* engagement.updateComment({
        ...comment,
        moderatorHiddenAt: time,
        moderatorHideReason: reason,
      })
      yield* clearCommentNotifications(comment.id)
      const recipeOpt = yield* (yield* RecipeStore).find(comment.recipeId)
      if (Option.isSome(recipeOpt) && comment.authorId !== null) {
        yield* notifyCommentModerated(comment.authorId, recipeOpt.value, comment.id, "hidden", time)
      }
    }
  }

  const related = yield* store.findByTarget(report.targetKind, report.targetId)
  let result: Report = {
    ...report,
    status: "hidden",
    resolvedAt: time,
    resolvedBy: moderatorId,
    resolutionReason: reason,
  }
  for (const item of related) {
    if (item.status !== "open" && item.id !== report.id) continue
    const next: Report = {
      ...item,
      status: "hidden",
      resolvedAt: time,
      resolvedBy: moderatorId,
      resolutionReason: reason,
    }
    yield* store.update(next)
    if (item.id === report.id) result = next
    if (item.reporterId !== null) {
      yield* notifyReportOutcome(item.reporterId, item.id, "hidden")
    }
  }
  return result
})

/** Restores a Moderator-hidden Recipe or Comment and notifies its author. */
export const restoreReportedContent = Effect.fn("restoreReportedContent")(function* (
  moderatorId: MemberId,
  reportId: ReportId,
) {
  yield* requireModerator(moderatorId)
  const store = yield* ReportStore
  const found = yield* store.find(reportId)
  if (Option.isNone(found)) return yield* new ReportNotFound({ id: reportId })
  const report = found.value
  const time = yield* now

  if (report.targetKind === "recipe") {
    const restored = yield* updateRecipeModeration(report.recipeId, {
      moderatorHiddenAt: null,
      moderatorHideReason: null,
    })
    if (restored !== null) {
      yield* (yield* TeaserCache).purgeTeaser(restored.id)
      yield* notifyRecipeModerated(restored, "restored", time)
    }
  } else {
    const engagement = yield* EngagementStore
    const commentOpt = yield* engagement.findComment(CommentId.make(report.targetId))
    if (Option.isSome(commentOpt)) {
      const comment = commentOpt.value
      yield* engagement.updateComment({
        ...comment,
        moderatorHiddenAt: null,
        moderatorHideReason: null,
      })
      const recipeOpt = yield* (yield* RecipeStore).find(comment.recipeId)
      if (Option.isSome(recipeOpt) && comment.authorId !== null) {
        yield* notifyCommentModerated(
          comment.authorId,
          recipeOpt.value,
          comment.id,
          "restored",
          time,
        )
      }
    }
  }

  const related = yield* store.findByTarget(report.targetKind, report.targetId)
  let result: Report = {
    ...report,
    status: "restored",
    resolvedAt: time,
    resolvedBy: moderatorId,
  }
  for (const item of related) {
    if (item.status !== "hidden" && item.id !== report.id) continue
    const next: Report = {
      ...item,
      status: "restored",
      resolvedAt: time,
      resolvedBy: moderatorId,
    }
    yield* store.update(next)
    if (item.id === report.id) result = next
  }
  return result
})

/**
 * Suspends a Member's account with a reason. Their content disappears for
 * everyone else; on sign-in they see the reason and have 30 days to download
 * their data (#50) before removal.
 */
export const suspendMember = Effect.fn("suspendMember")(function* (
  moderatorId: MemberId,
  targetMemberId: MemberId,
  reason: string,
) {
  yield* requireModerator(moderatorId)
  if (moderatorId === targetMemberId) return yield* new CannotSuspendSelf()
  const time = yield* now
  yield* (yield* MemberStore).suspend(targetMemberId, reason, time)

  // Purge cached teasers for any of the suspended Member's Public Recipes.
  const owned = yield* (yield* RecipeStore).listOwnedBy(targetMemberId, {
    cursor: null,
    limit: 200,
  })
  const cache = yield* TeaserCache
  yield* Effect.forEach(
    owned.recipes.filter((r) => r.state === "published" && r.visibility === "public"),
    (r) => cache.purgeTeaser(r.id),
    { concurrency: 10, discard: true },
  )

  return {
    memberId: targetMemberId,
    reason,
    suspendedAt: time,
    removeAt: suspensionRemoveAt(time),
  } satisfies SuspensionRecord
})
