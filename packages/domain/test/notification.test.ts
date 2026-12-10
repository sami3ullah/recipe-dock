import { describe, expect, it } from "vitest"

import {
  formatNotification,
  GroupId,
  MemberId,
  NotificationId,
  notificationsDueBefore,
  type NotificationView,
  RecipeId,
  unreadBadgeLabel,
} from "../src/index.ts"

const member = (name: string) => ({
  id: MemberId.make(`member-${name.toLowerCase()}`),
  displayName: name,
  avatarUrl: null,
  country: null,
})

const view = (overrides: Partial<NotificationView>): NotificationView => ({
  id: NotificationId.make("n-1"),
  kind: "recipe_liked",
  leadActor: member("Amna"),
  actorCount: 1,
  recipeId: RecipeId.make("r-1"),
  commentId: null,
  groupId: null,
  targetTitle: "Nihari",
  groupName: null,
  read: false,
  bumpedAt: 1_000_000,
  ...overrides,
})

describe("formatNotification", () => {
  it("formats a single Like and collapsed Likes", () => {
    expect(formatNotification(view({ kind: "recipe_liked", actorCount: 1 }))).toBe(
      "Amna liked Nihari",
    )
    expect(formatNotification(view({ kind: "recipe_liked", actorCount: 2 }))).toBe(
      "Amna and 1 other liked Nihari",
    )
    expect(formatNotification(view({ kind: "recipe_liked", actorCount: 5 }))).toBe(
      "Amna and 4 others liked Nihari",
    )
  })

  it("formats top-level Comments and replies", () => {
    expect(formatNotification(view({ kind: "recipe_comment" }))).toBe("Amna commented on Nihari")
    expect(formatNotification(view({ kind: "comment_reply" }))).toBe(
      "Amna replied to your comment on Nihari",
    )
  })

  it("formats Group Notifications", () => {
    const groupId = GroupId.make("g-1")
    expect(
      formatNotification(
        view({ kind: "group_added", recipeId: null, groupId, targetTitle: "Family Kitchen" }),
      ),
    ).toBe("Amna added you to Family Kitchen")
    expect(
      formatNotification(
        view({ kind: "group_removed", recipeId: null, groupId, targetTitle: "Family Kitchen" }),
      ),
    ).toBe("You were removed from Family Kitchen")
    expect(
      formatNotification(
        view({ kind: "group_deleted", recipeId: null, groupId, targetTitle: "Family Kitchen" }),
      ),
    ).toBe("Family Kitchen was deleted")
    expect(
      formatNotification(
        view({ kind: "group_joined", recipeId: null, groupId, targetTitle: "Family Kitchen" }),
      ),
    ).toBe("Amna joined Family Kitchen")
    expect(
      formatNotification(
        view({ kind: "group_admin", recipeId: null, groupId, targetTitle: "Family Kitchen" }),
      ),
    ).toBe("You are now Group Admin of Family Kitchen")
    expect(
      formatNotification(
        view({
          kind: "group_recipe_removed",
          groupId,
          targetTitle: "Nihari",
          groupName: "Family Kitchen",
        }),
      ),
    ).toBe("Nihari was removed from Family Kitchen")
  })

  it("formats Moderation Notifications without naming any reporter", () => {
    expect(
      formatNotification(
        view({
          kind: "report_dismissed",
          leadActor: null,
          actorCount: 0,
          recipeId: null,
          targetTitle: null,
        }),
      ),
    ).toBe("Your report was reviewed and no action was taken")
    expect(
      formatNotification(
        view({
          kind: "report_actioned",
          leadActor: null,
          actorCount: 0,
          recipeId: null,
          targetTitle: null,
        }),
      ),
    ).toBe("Your report was reviewed and the content was hidden")
    expect(
      formatNotification(
        view({
          kind: "recipe_hidden",
          leadActor: null,
          actorCount: 0,
          targetTitle: "Nihari",
        }),
      ),
    ).toBe("Nihari was hidden by a Moderator")
    expect(
      formatNotification(
        view({
          kind: "recipe_restored",
          leadActor: null,
          actorCount: 0,
          targetTitle: "Nihari",
        }),
      ),
    ).toBe("Nihari was restored by a Moderator")
    expect(
      formatNotification(
        view({
          kind: "comment_hidden",
          leadActor: null,
          actorCount: 0,
          targetTitle: "Nihari",
        }),
      ),
    ).toBe("Your comment on Nihari was hidden by a Moderator")
    expect(
      formatNotification(
        view({
          kind: "comment_restored",
          leadActor: null,
          actorCount: 0,
          targetTitle: "Nihari",
        }),
      ),
    ).toBe("Your comment on Nihari was restored by a Moderator")
  })
})

describe("unreadBadgeLabel", () => {
  it("hides 0 and caps at 9+", () => {
    expect(unreadBadgeLabel(0)).toBeNull()
    expect(unreadBadgeLabel(-1)).toBeNull()
    expect(unreadBadgeLabel(1)).toBe("1")
    expect(unreadBadgeLabel(9)).toBe("9")
    expect(unreadBadgeLabel(10)).toBe("9+")
    expect(unreadBadgeLabel(42)).toBe("9+")
  })
})

describe("notificationsDueBefore", () => {
  it("returns the cutoff 90 days before now", () => {
    const day = 24 * 60 * 60 * 1000
    const nowMs = 1_700_000_000_000
    expect(notificationsDueBefore(nowMs)).toBe(nowMs - 90 * day)
  })
})
