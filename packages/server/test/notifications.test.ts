import { describe, expect, it } from "vitest"

import { formatNotification, type NotificationView } from "@recipe-dock/domain"

import { commentOn, deleteComment, like, unlike } from "./engagement.ts"
import { createGroup, joined, post } from "./groups.ts"
import { setup } from "./harness.ts"
import {
  createPublished,
  deleteRecipe,
  publish,
  publishableRecipe,
  type RecipeJson,
  unpublish,
} from "./recipes.ts"

interface NotificationPageJson {
  readonly notifications: ReadonlyArray<NotificationView>
  readonly unreadCount: number
  readonly nextCursor: string | null
}

const notificationsOf = async (api: ReturnType<typeof setup>, as: string) => {
  const res = await api.call("/api/me/notifications", { as })
  expect(res.status).toBe(200)
  return res.json<NotificationPageJson>()
}

const unreadCountOf = async (api: ReturnType<typeof setup>, as: string) => {
  const res = await api.call("/api/me/notifications/unread-count", { as })
  expect(res.status).toBe(200)
  return (await res.json<{ count: number }>()).count
}

const markAllRead = async (api: ReturnType<typeof setup>, as: string) => {
  const res = await api.call("/api/me/notifications/read-all", { as, method: "POST" })
  expect(res.status).toBe(204)
}

const markRead = async (api: ReturnType<typeof setup>, as: string, id: string) => {
  const res = await api.call(`/api/me/notifications/${id}/read`, { as, method: "POST" })
  expect(res.status).toBe(204)
}

describe("Notifications: Comments and replies", () => {
  it("notifies Recipe owner of top-level Comments and parent author of replies, never collapsing", async () => {
    const api = setup()
    const amna = await api.signUpWithGoogle({ name: "Amna" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const sana = await api.signUpWithGoogle({ name: "Sana" })
    const recipe = await createPublished(
      api,
      amna,
      "public",
      publishableRecipe({ title: "Nihari" }),
    )

    await api.clock.setTime(1_000_000)
    const c1 = await commentOn(api, bilal, recipe.id, "Looks wonderful!")
    await api.clock.adjust("1 minute")
    const c2 = await commentOn(api, sana, recipe.id, "Making this tonight")

    const amnaList = await notificationsOf(api, amna)
    expect(amnaList.unreadCount).toBe(2)
    expect(amnaList.notifications.map(formatNotification)).toEqual([
      "Sana commented on Nihari",
      "Bilal commented on Nihari",
    ])
    expect(amnaList.notifications[0]?.commentId).toBe(c2.id)
    expect(amnaList.notifications[1]?.commentId).toBe(c1.id)

    // Reply to Bilal's comment notifies Bilal (not Amna again)
    await api.clock.adjust("1 minute")
    const reply = await commentOn(api, sana, recipe.id, "Agreed!", c1.id)

    const bilalList = await notificationsOf(api, bilal)
    expect(bilalList.unreadCount).toBe(1)
    expect(bilalList.notifications[0]?.kind).toBe("comment_reply")
    expect(bilalList.notifications[0]?.commentId).toBe(reply.id)
    expect(formatNotification(bilalList.notifications[0]!)).toBe(
      "Sana replied to your comment on Nihari",
    )

    // Amna still has only the 2 top-level comment notifications
    expect((await notificationsOf(api, amna)).notifications).toHaveLength(2)
  })

  it("never notifies for own Comments or replies, and never creates two Notifications for one reply", async () => {
    const api = setup()
    const amna = await api.signUpWithGoogle({ name: "Amna" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const recipe = await createPublished(
      api,
      amna,
      "public",
      publishableRecipe({ title: "Nihari" }),
    )

    // Owner comments on own Recipe and replies to own Comment -> 0 notifications
    const ownComment = await commentOn(api, amna, recipe.id, "Best with naan")
    await commentOn(api, amna, recipe.id, "Fresh naan!", ownComment.id)
    expect((await notificationsOf(api, amna)).notifications).toHaveLength(0)

    // Bilal replies to Amna's Comment on Amna's Recipe -> exactly 1 notification (comment_reply)
    await commentOn(api, bilal, recipe.id, "Trying it!", ownComment.id)
    const amnaList = await notificationsOf(api, amna)
    expect(amnaList.notifications).toHaveLength(1)
    expect(amnaList.notifications[0]?.kind).toBe("comment_reply")
    expect((await notificationsOf(api, bilal)).notifications).toHaveLength(0)
  })
})

describe("Notifications: Likes collapsing and de-duplication", () => {
  it("collapses Likes per Recipe, moves to the top on each new Like, and ignores duplicate PUTs", async () => {
    const api = setup()
    const owner = await api.signUpWithGoogle({ name: "Owner" })
    const liker1 = await api.signUpWithGoogle({ name: "Zara" })
    const liker2 = await api.signUpWithGoogle({ name: "Bilal" })
    const liker3 = await api.signUpWithGoogle({ name: "Sana" })
    const liker4 = await api.signUpWithGoogle({ name: "Omar" })
    const liker5 = await api.signUpWithGoogle({ name: "Amna" })

    const nihari = await createPublished(
      api,
      owner,
      "public",
      publishableRecipe({ title: "Nihari" }),
    )
    const biryani = await createPublished(
      api,
      owner,
      "public",
      publishableRecipe({ title: "Biryani" }),
    )

    await api.clock.setTime(1_000_000)
    await like(api, liker1, nihari.id)
    await api.clock.adjust("1 minute")
    await commentOn(api, liker1, biryani.id, "Love biryani")

    // Comment on Biryani is newer than the first Like on Nihari
    let list = await notificationsOf(api, owner)
    expect(list.notifications.map(formatNotification)).toEqual([
      "Zara commented on Biryani",
      "Zara liked Nihari",
    ])

    // Mark all read, then repeat Zara's Like (idempotent) -> stays read and does not bump
    await markAllRead(api, owner)
    expect(await unreadCountOf(api, owner)).toBe(0)
    await api.clock.adjust("1 minute")
    await like(api, liker1, nihari.id)
    expect(await unreadCountOf(api, owner)).toBe(0)

    // 4 more Members like Nihari -> collapses into 1 Notification, moves to top, becomes unread
    await api.clock.adjust("1 minute")
    await like(api, liker2, nihari.id)
    await api.clock.adjust("1 minute")
    await like(api, liker3, nihari.id)
    await api.clock.adjust("1 minute")
    await like(api, liker4, nihari.id)
    await api.clock.adjust("1 minute")
    await like(api, liker5, nihari.id)

    list = await notificationsOf(api, owner)
    expect(list.unreadCount).toBe(1)
    expect(list.notifications).toHaveLength(2)
    expect(formatNotification(list.notifications[0]!)).toBe("Amna and 4 others liked Nihari")
    expect(list.notifications[0]?.read).toBe(false)

    // Unliking reduces the count; unliking all removes the Notification
    await unlike(api, liker5, nihari.id)
    list = await notificationsOf(api, owner)
    expect(formatNotification(list.notifications[0]!)).toBe("Omar and 3 others liked Nihari")

    await Promise.all(
      [liker1, liker2, liker3, liker4].map((member) => unlike(api, member, nihari.id)),
    )
    list = await notificationsOf(api, owner)
    expect(list.notifications).toHaveLength(1)
    expect(list.notifications[0]?.kind).toBe("recipe_comment")
  })
})

describe("Notifications: Groups", () => {
  it("notifies Group Admin on join, Member on removal, Group Admin handover, Recipe removal, and Group deletion", async () => {
    const api = setup()
    const admin = await api.signUpWithGoogle({ name: "Amna" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const sana = await api.signUpWithGoogle({ name: "Sana" })

    await api.clock.setTime(2_000_000)
    const group = await createGroup(api, admin, "Khan Family")

    // Bilal joins -> Admin notified; joining twice does not duplicate
    await api.clock.adjust("1 minute")
    await joined(api, bilal, group.inviteToken)
    await joined(api, bilal, group.inviteToken)

    let adminList = await notificationsOf(api, admin)
    expect(adminList.notifications.map(formatNotification)).toEqual(["Bilal joined Khan Family"])

    // Sana joins -> Admin notified
    await api.clock.adjust("1 minute")
    await joined(api, sana, group.inviteToken)

    // Bilal shares a Recipe to the Group; Admin removes it -> Bilal notified
    await api.clock.adjust("1 minute")
    const bilalRecipe = await createPublished(
      api,
      bilal,
      "group",
      publishableRecipe({ title: "Daal" }),
      [group.id],
    )
    const removeRecipeRes = await post(
      api,
      admin,
      `/api/groups/${group.id}/recipes/${bilalRecipe.id}/remove`,
    )
    expect(removeRecipeRes.status).toBe(204)

    let bilalList = await notificationsOf(api, bilal)
    expect(bilalList.notifications.map(formatNotification)).toEqual([
      "Daal was removed from Khan Family",
    ])

    // Admin removes Sana -> Sana gets group_removed
    await api.clock.adjust("1 minute")
    const removeMemberRes = await post(
      api,
      admin,
      `/api/groups/${group.id}/members/${sana}/remove`,
      { resetInvite: false },
    )
    expect(removeMemberRes.status).toBe(204)
    expect((await notificationsOf(api, sana)).notifications.map(formatNotification)).toEqual([
      "You were removed from Khan Family",
    ])

    // Admin hands Group Admin to Bilal -> Bilal gets group_admin
    await api.clock.adjust("1 minute")
    const makeAdminRes = await post(
      api,
      admin,
      `/api/groups/${group.id}/members/${bilal}/make-admin`,
    )
    expect(makeAdminRes.status).toBe(200)
    bilalList = await notificationsOf(api, bilal)
    expect(bilalList.notifications[0]?.kind).toBe("group_admin")
    expect(formatNotification(bilalList.notifications[0]!)).toBe(
      "You are now Group Admin of Khan Family",
    )

    // Bilal deletes the Group -> Amna gets group_deleted, Bilal does not; live group notifications for Khan Family are cleared
    await api.clock.adjust("1 minute")
    const deleteRes = await post(api, bilal, `/api/groups/${group.id}/delete`, {
      name: "Khan Family",
    })
    expect(deleteRes.status).toBe(204)

    adminList = await notificationsOf(api, admin)
    expect(adminList.notifications.map(formatNotification)).toEqual(["Khan Family was deleted"])
    expect((await notificationsOf(api, bilal)).notifications.map(({ kind }) => kind)).toEqual([
      "group_recipe_removed",
    ])
  })

  it("notifies the longest-standing member when the Group Admin leaves", async () => {
    const api = setup()
    const admin = await api.signUpWithGoogle({ name: "Amna" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })

    await api.clock.setTime(3_000_000)
    const group = await createGroup(api, admin, "Sunday Cooks")
    await api.clock.adjust("1 minute")
    await joined(api, bilal, group.inviteToken)

    await api.clock.adjust("1 minute")
    const leaveRes = await post(api, admin, `/api/groups/${group.id}/leave`)
    expect(leaveRes.status).toBe(204)

    const bilalList = await notificationsOf(api, bilal)
    expect(bilalList.notifications.map(formatNotification)).toEqual([
      "You are now Group Admin of Sunday Cooks",
    ])
    // Admin who left has their live group notification cleared
    expect((await notificationsOf(api, admin)).notifications).toHaveLength(0)
  })
})

describe("Notifications: Read state and Cleanup", () => {
  it("marks one Notification read or all read", async () => {
    const api = setup()
    const owner = await api.signUpWithGoogle({ name: "Amna" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const recipe = await createPublished(
      api,
      owner,
      "public",
      publishableRecipe({ title: "Nihari" }),
    )

    await commentOn(api, bilal, recipe.id, "First")
    await commentOn(api, bilal, recipe.id, "Second")

    let list = await notificationsOf(api, owner)
    expect(list.unreadCount).toBe(2)

    await markRead(api, owner, list.notifications[0]!.id)
    expect(await unreadCountOf(api, owner)).toBe(1)

    await markAllRead(api, owner)
    expect(await unreadCountOf(api, owner)).toBe(0)
    list = await notificationsOf(api, owner)
    expect(list.notifications.every((n) => n.read)).toBe(true)
  })

  it("deletes Notifications as soon as their target is gone or no longer visible", async () => {
    const api = setup()
    const owner = await api.signUpWithGoogle({ name: "Amna" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const group = await createGroup(api, owner, "Family")
    await joined(api, bilal, group.inviteToken)

    const recipe = await createPublished(
      api,
      owner,
      "group",
      publishableRecipe({ title: "Biryani" }),
      [group.id],
    )

    // 1. Deleted Comment removes its Notification immediately
    const c1 = await commentOn(api, bilal, recipe.id, "Yum!")
    expect(
      (await notificationsOf(api, owner)).notifications.some((n) => n.commentId === c1.id),
    ).toBe(true)
    await deleteComment(api, bilal, c1.id)
    expect(
      (await notificationsOf(api, owner)).notifications.some((n) => n.commentId === c1.id),
    ).toBe(false)

    // 2. Narrowing Visibility (Group -> Private) removes reply Notification for non-owner
    const c2 = await commentOn(api, bilal, recipe.id, "How much salt?")
    await commentOn(api, owner, recipe.id, "One teaspoon", c2.id)
    expect((await notificationsOf(api, bilal)).notifications).toHaveLength(1)

    const narrowed = await publish(api, owner, recipe, "private")
    expect(narrowed.status).toBe(200)
    expect((await notificationsOf(api, bilal)).notifications).toHaveLength(0)

    // 3. Unpublishing removes engagement Notifications
    const narrowedRecipe = await narrowed.json<RecipeJson>()
    const republished = await publish(api, owner, narrowedRecipe, "group", [group.id])
    expect(republished.status).toBe(200)
    await like(api, bilal, (await republished.json<RecipeJson>()).id)
    expect(
      (await notificationsOf(api, owner)).notifications.some((n) => n.kind === "recipe_liked"),
    ).toBe(true)
    await unpublish(api, owner, recipe.id)
    expect(
      (await notificationsOf(api, owner)).notifications.some((n) => n.recipeId === recipe.id),
    ).toBe(false)

    // 4. Deleting a Recipe removes all its Notifications
    const r2 = await createPublished(api, owner, "public", publishableRecipe({ title: "Chai" }))
    await like(api, bilal, r2.id)
    expect(
      (await notificationsOf(api, owner)).notifications.some((n) => n.recipeId === r2.id),
    ).toBe(true)
    await deleteRecipe(api, owner, r2.id)
    expect(
      (await notificationsOf(api, owner)).notifications.some((n) => n.recipeId === r2.id),
    ).toBe(false)
  })

  it("erases Notifications after 90 days in the daily cleanup job using the Clock", async () => {
    const api = setup()
    const owner = await api.signUpWithGoogle({ name: "Amna" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const recipe = await createPublished(
      api,
      owner,
      "public",
      publishableRecipe({ title: "Nihari" }),
    )

    await api.clock.setTime(10_000_000)
    await commentOn(api, bilal, recipe.id, "Old comment")

    // After 89 days: still there
    await api.clock.adjust("89 days")
    await api.runDailyCleanup()
    expect((await notificationsOf(api, owner)).notifications).toHaveLength(1)

    // Add a fresh Notification on day 89
    await commentOn(api, bilal, recipe.id, "Fresh comment")
    expect((await notificationsOf(api, owner)).notifications).toHaveLength(2)

    // Advance 1 more day (day 90 for the first, day 1 for the second)
    await api.clock.adjust("1 days")
    await api.runDailyCleanup()

    const remaining = await notificationsOf(api, owner)
    expect(remaining.notifications).toHaveLength(1)
    expect(remaining.unreadCount).toBe(1)
  })
})
