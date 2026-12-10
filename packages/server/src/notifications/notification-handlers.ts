import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import type { MemberStore, NotificationStore, RecipeStore } from "@recipe-dock/domain"
import {
  markAllNotificationsRead,
  markNotificationRead,
  myNotifications,
  unreadNotificationsCount,
} from "@recipe-dock/domain"

import { Api } from "../api.ts"
import { makeMemberRunner } from "../member-runner.ts"

type Ports = NotificationStore | MemberStore | RecipeStore

export const NotificationsHandlers = HttpApiBuilder.group(
  Api,
  "notifications",
  Effect.fn(function* (handlers) {
    const asMember = yield* makeMemberRunner<Ports>()
    return handlers
      .handle("list", ({ query }) =>
        asMember((member) => myNotifications(member, query.cursor ?? null)),
      )
      .handle("unreadCount", () => asMember((member) => unreadNotificationsCount(member)))
      .handle("markAllRead", () => asMember((member) => markAllNotificationsRead(member)))
      .handle("markRead", ({ params }) =>
        asMember((member) => markNotificationRead(member, params.notificationId)),
      )
  }),
)
