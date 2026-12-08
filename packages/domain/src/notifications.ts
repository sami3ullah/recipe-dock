/**
 * Notification use cases: creating, collapsing Likes, de-duplicating,
 * reading, marking read, and cleaning up when targets disappear or age past
 * 90 days. Time comes from the Clock port.
 */
import { Effect } from "effect"

import type { Comment, CommentId } from "./comment.ts"
import type { DataExportId } from "./data-export.ts"
import type { Group, GroupId } from "./group.ts"
import type { MemberId } from "./member.ts"
import type {
  Notification,
  NotificationKind,
  NotificationPage,
  NotificationView,
} from "./notification.ts"
import { NotificationId, notificationsDueBefore } from "./notification.ts"
import { GroupStore, MemberStore, NotificationStore, now, RecipeStore } from "./ports.ts"
import type { Recipe, RecipeId } from "./recipe.ts"
import { recipeAccess } from "./recipe-access.ts"

const NOTIFICATIONS_PAGE = 50

const LIVE_GROUP_KINDS: ReadonlyArray<NotificationKind> = [
  "group_added",
  "group_joined",
  "group_admin",
]

const ENGAGEMENT_KINDS: ReadonlyArray<NotificationKind> = [
  "recipe_liked",
  "recipe_comment",
  "comment_reply",
]

export interface NotifyInput {
  readonly recipientId: MemberId
  readonly actorId: MemberId | null
  readonly kind: Exclude<NotificationKind, "recipe_liked">
  readonly eventKey: string
  readonly recipeId?: RecipeId | null
  readonly commentId?: CommentId | null
  readonly groupId?: GroupId | null
  readonly exportId?: DataExportId | null
  readonly targetTitle?: string | null
  readonly groupName?: string | null
}

/**
 * Emits a Notification for `recipientId`. Never notifies a Member of their
 * own action, and de-duplicates on `(recipientId, eventKey)` so one event
 * never creates two Notifications for one Member.
 */
export const notify = Effect.fn("notify")(function* (input: NotifyInput) {
  if (input.actorId !== null && input.recipientId === input.actorId) return
  const time = yield* now
  const store = yield* NotificationStore
  yield* store.insertIfNew({
    id: NotificationId.make(crypto.randomUUID()),
    recipientId: input.recipientId,
    kind: input.kind,
    eventKey: input.eventKey,
    actorIds: input.actorId === null ? [] : [input.actorId],
    recipeId: input.recipeId ?? null,
    commentId: input.commentId ?? null,
    groupId: input.groupId ?? null,
    exportId: input.exportId ?? null,
    targetTitle: input.targetTitle ?? null,
    groupName: input.groupName ?? null,
    readAt: null,
    createdAt: time,
    bumpedAt: time,
  })
})

/** Collapses a Like into the owner's single Like Notification for the Recipe. */
export const notifyLike = Effect.fn("notifyLike")(function* (actorId: MemberId, recipe: Recipe) {
  if (actorId === recipe.ownerId) return
  const store = yield* NotificationStore
  yield* store.upsertCollapsedLike({
    id: NotificationId.make(crypto.randomUUID()),
    recipientId: recipe.ownerId,
    actorId,
    recipeId: recipe.id,
    recipeTitle: recipe.title,
    at: yield* now,
  })
})

/** Syncs a Recipe's collapsed Like Notification with its remaining likers (deleting it if none). */
export const syncLikesNotification = Effect.fn("syncLikesNotification")(function* (
  recipe: Recipe,
  remainingLikers: ReadonlyArray<MemberId>,
) {
  const actors = remainingLikers.filter((id) => id !== recipe.ownerId)
  yield* (yield* NotificationStore).syncLikeActors(recipe.ownerId, recipe.id, actors)
})

/**
 * Notifies about a new Comment: replies notify the parent Comment's author;
 * top-level Comments notify the Recipe's owner. Comments never collapse.
 */
export const notifyComment = Effect.fn("notifyComment")(function* (
  comment: Comment,
  recipe: Recipe,
  parentAuthorId: MemberId | null,
) {
  if (comment.parentId !== null) {
    if (parentAuthorId === null) return
    yield* notify({
      recipientId: parentAuthorId,
      actorId: comment.authorId,
      kind: "comment_reply",
      eventKey: `comment_reply:${comment.id}`,
      recipeId: recipe.id,
      commentId: comment.id,
      targetTitle: recipe.title,
    })
    return
  }
  yield* notify({
    recipientId: recipe.ownerId,
    actorId: comment.authorId,
    kind: "recipe_comment",
    eventKey: `recipe_comment:${comment.id}`,
    recipeId: recipe.id,
    commentId: comment.id,
    targetTitle: recipe.title,
  })
})

export const notifyGroupJoined = Effect.fn("notifyGroupJoined")(function* (
  group: Group,
  joinedMemberId: MemberId,
  joinedAt: number,
) {
  yield* notify({
    recipientId: group.adminId,
    actorId: joinedMemberId,
    kind: "group_joined",
    eventKey: `group_joined:${group.id}:${joinedMemberId}:${joinedAt}`,
    groupId: group.id,
    targetTitle: group.name,
    groupName: group.name,
  })
})

export const notifyGroupAdded = Effect.fn("notifyGroupAdded")(function* (
  group: Group,
  addedMemberId: MemberId,
  actorId: MemberId,
) {
  const time = yield* now
  yield* notify({
    recipientId: addedMemberId,
    actorId,
    kind: "group_added",
    eventKey: `group_added:${group.id}:${addedMemberId}:${time}`,
    groupId: group.id,
    targetTitle: group.name,
    groupName: group.name,
  })
})

export const notifyGroupRemoved = Effect.fn("notifyGroupRemoved")(function* (
  group: Group,
  removedMemberId: MemberId,
  actorId: MemberId,
) {
  const time = yield* now
  yield* notify({
    recipientId: removedMemberId,
    actorId,
    kind: "group_removed",
    eventKey: `group_removed:${group.id}:${removedMemberId}:${time}`,
    groupId: group.id,
    targetTitle: group.name,
    groupName: group.name,
  })
})

export const notifyGroupDeleted = Effect.fn("notifyGroupDeleted")(function* (
  group: Group,
  memberIds: ReadonlyArray<MemberId>,
  actorId: MemberId,
) {
  yield* Effect.forEach(
    memberIds,
    (recipientId) =>
      notify({
        recipientId,
        actorId,
        kind: "group_deleted",
        eventKey: `group_deleted:${group.id}`,
        groupId: group.id,
        targetTitle: group.name,
        groupName: group.name,
      }),
    { discard: true },
  )
})

export const notifyGroupAdmin = Effect.fn("notifyGroupAdmin")(function* (
  group: Group,
  newAdminId: MemberId,
  actorId: MemberId,
) {
  const time = yield* now
  yield* notify({
    recipientId: newAdminId,
    actorId,
    kind: "group_admin",
    eventKey: `group_admin:${group.id}:${newAdminId}:${time}`,
    groupId: group.id,
    targetTitle: group.name,
    groupName: group.name,
  })
})

export const notifyGroupRecipeRemoved = Effect.fn("notifyGroupRecipeRemoved")(function* (
  group: Group,
  recipe: Recipe,
  actorId: MemberId,
) {
  const time = yield* now
  yield* notify({
    recipientId: recipe.ownerId,
    actorId,
    kind: "group_recipe_removed",
    eventKey: `group_recipe_removed:${group.id}:${recipe.id}:${time}`,
    recipeId: recipe.id,
    groupId: group.id,
    targetTitle: recipe.title,
    groupName: group.name,
  })
})

/** Notifies a reporter of the outcome of their Report (dismissed or content hidden). */
export const notifyReportOutcome = Effect.fn("notifyReportOutcome")(function* (
  reporterId: MemberId,
  reportId: string,
  outcome: "dismissed" | "hidden",
) {
  yield* notify({
    recipientId: reporterId,
    actorId: null,
    kind: outcome === "dismissed" ? "report_dismissed" : "report_actioned",
    eventKey: `report_outcome:${reportId}:${outcome}`,
  })
})

/** Notifies a Recipe's owner when a Moderator hides or restores it. Never names any reporter. */
export const notifyRecipeModerated = Effect.fn("notifyRecipeModerated")(function* (
  recipe: Recipe,
  action: "hidden" | "restored",
  at: number,
) {
  yield* notify({
    recipientId: recipe.ownerId,
    actorId: null,
    kind: action === "hidden" ? "recipe_hidden" : "recipe_restored",
    eventKey: `recipe_moderated:${recipe.id}:${action}:${at}`,
    recipeId: recipe.id,
    targetTitle: recipe.title,
  })
})

/** Notifies a Comment's author when a Moderator hides or restores it. Never names any reporter. */
export const notifyCommentModerated = Effect.fn("notifyCommentModerated")(function* (
  authorId: MemberId,
  recipe: Recipe,
  commentId: CommentId,
  action: "hidden" | "restored",
  at: number,
) {
  yield* notify({
    recipientId: authorId,
    actorId: null,
    kind: action === "hidden" ? "comment_hidden" : "comment_restored",
    eventKey: `comment_moderated:${commentId}:${action}:${at}`,
    recipeId: recipe.id,
    commentId,
    targetTitle: recipe.title,
  })
})

const isRecipeNotificationVisible = (
  item: Notification,
  recipe: Recipe,
  recipientGroupIds: ReadonlyArray<string>,
): boolean => {
  if (recipe.deletedAt !== null) return false
  if (
    item.kind === "group_recipe_removed" ||
    item.kind === "recipe_hidden" ||
    item.kind === "recipe_restored"
  ) {
    return recipe.ownerId === item.recipientId
  }
  return (
    recipe.state === "published" &&
    recipeAccess(item.recipientId, recipe, recipientGroupIds) === "full"
  )
}

/** Deletes Notifications on `recipe` whose recipient can no longer see it. */
export const pruneInvisibleRecipeNotifications = Effect.fn("pruneInvisibleRecipeNotifications")(
  function* (recipe: Recipe) {
    const store = yield* NotificationStore
    const groups = yield* GroupStore
    const items = yield* store.listForRecipe(recipe.id)
    if (items.length === 0) return

    const recipients = [...new Set(items.map(({ recipientId }) => recipientId))]
    const groupIdsByMember = new Map<MemberId, ReadonlyArray<string>>()
    yield* Effect.forEach(
      recipients,
      (memberId) =>
        groups.groupsOf(memberId).pipe(
          Effect.map((list) =>
            groupIdsByMember.set(
              memberId,
              list.map(({ id }) => id),
            ),
          ),
        ),
      { discard: true },
    )

    const invisible = items
      .filter(
        (item) =>
          !isRecipeNotificationVisible(item, recipe, groupIdsByMember.get(item.recipientId) ?? []),
      )
      .map(({ id }) => id)
    yield* store.deleteByIds(invisible)
  },
)

/** Deletes a Member's Recipe Notifications for Recipes they can no longer see. */
export const pruneInvisibleNotificationsForMember = Effect.fn(
  "pruneInvisibleNotificationsForMember",
)(function* (memberId: MemberId) {
  const store = yield* NotificationStore
  const items = yield* store.listForMemberWithRecipe(memberId)
  if (items.length === 0) return

  const recipeIds = [
    ...new Set(items.flatMap(({ recipeId }) => (recipeId === null ? [] : [recipeId]))),
  ]
  const recipes = yield* (yield* RecipeStore).findMany(recipeIds)
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]))
  const memberGroupIds = (yield* (yield* GroupStore).groupsOf(memberId)).map(({ id }) => id)

  const invisible = items
    .filter((item) => {
      if (item.recipeId === null) return false
      const recipe = byId.get(item.recipeId)
      return recipe === undefined || !isRecipeNotificationVisible(item, recipe, memberGroupIds)
    })
    .map(({ id }) => id)
  yield* store.deleteByIds(invisible)
})

export const clearCommentNotifications = Effect.fn("clearCommentNotifications")(function* (
  commentId: CommentId,
) {
  yield* (yield* NotificationStore).deleteForComment(commentId)
})

export const clearRecipeEngagementNotifications = Effect.fn("clearRecipeEngagementNotifications")(
  function* (recipeId: RecipeId) {
    yield* (yield* NotificationStore).deleteForRecipe(recipeId, ENGAGEMENT_KINDS)
  },
)

export const clearAllRecipeNotifications = Effect.fn("clearAllRecipeNotifications")(function* (
  recipeId: RecipeId,
) {
  yield* (yield* NotificationStore).deleteForRecipe(recipeId)
})

export const clearLiveGroupNotifications = Effect.fn("clearLiveGroupNotifications")(function* (
  groupId: GroupId,
  recipientId?: MemberId,
) {
  yield* (yield* NotificationStore).deleteForGroup(groupId, LIVE_GROUP_KINDS, recipientId)
})

/** The Member's Notifications, newest bumped first, with unread count. */
export const myNotifications = Effect.fn("myNotifications")(function* (
  memberId: MemberId,
  cursor: string | null,
) {
  const store = yield* NotificationStore
  const members = yield* MemberStore
  const recipes = yield* RecipeStore
  const [page, unreadCount] = yield* Effect.all([
    store.listFor(memberId, { cursor, limit: NOTIFICATIONS_PAGE }),
    store.unreadCount(memberId),
  ])

  const leadActorIds = [
    ...new Set(
      page.notifications.flatMap(({ actorIds }) =>
        actorIds[0] === undefined ? [] : [actorIds[0]],
      ),
    ),
  ]
  const recipeIds = [
    ...new Set(page.notifications.flatMap(({ recipeId }) => (recipeId === null ? [] : [recipeId]))),
  ]

  const [profiles, foundRecipes] = yield* Effect.all([
    leadActorIds.length === 0 ? Effect.succeed([]) : members.profiles(leadActorIds),
    recipeIds.length === 0 ? Effect.succeed([]) : recipes.findMany(recipeIds),
  ])

  const profileById = new Map(profiles.map((profile) => [profile.id, profile]))
  const titleByRecipeId = new Map(foundRecipes.map((recipe) => [recipe.id, recipe.title]))

  const views: Array<NotificationView> = page.notifications.map((item) => {
    const leadId = item.actorIds[0]
    const liveTitle = item.recipeId === null ? undefined : titleByRecipeId.get(item.recipeId)
    return {
      id: item.id,
      kind: item.kind,
      leadActor: leadId === undefined ? null : (profileById.get(leadId) ?? null),
      actorCount: item.actorIds.length,
      recipeId: item.recipeId,
      commentId: item.commentId,
      groupId: item.groupId,
      exportId: item.exportId ?? null,
      targetTitle: liveTitle ?? item.targetTitle,
      groupName: item.groupName,
      read: item.readAt !== null,
      bumpedAt: item.bumpedAt,
    }
  })

  return {
    notifications: views,
    unreadCount,
    nextCursor: page.nextCursor,
  } satisfies NotificationPage
})

export const unreadNotificationsCount = Effect.fn("unreadNotificationsCount")(function* (
  memberId: MemberId,
) {
  return { count: yield* (yield* NotificationStore).unreadCount(memberId) }
})

export const markAllNotificationsRead = Effect.fn("markAllNotificationsRead")(function* (
  memberId: MemberId,
) {
  yield* (yield* NotificationStore).markAllRead(memberId, yield* now)
})

export const markNotificationRead = Effect.fn("markNotificationRead")(function* (
  memberId: MemberId,
  id: NotificationId,
) {
  yield* (yield* NotificationStore).markRead(memberId, id, yield* now)
})

/** Erases Notifications bumped 90 or more days ago, up to `limit`. Returns how many were erased. */
export const purgeExpiredNotifications = Effect.fn("purgeExpiredNotifications")(function* (
  limit: number,
) {
  const time = yield* now
  return yield* (yield* NotificationStore).deleteExpiredBefore(notificationsDueBefore(time), limit)
})
