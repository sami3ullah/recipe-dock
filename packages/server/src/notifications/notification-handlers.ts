import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import type { MemberId, MemberStore, NotificationStore, RecipeStore } from "@recipe-dock/domain"
import {
  markAllNotificationsRead,
  markNotificationRead,
  myNotifications,
  unreadNotificationsCount,
} from "@recipe-dock/domain"

import { Api, CurrentMember } from "../api.ts"

type Ports = NotificationStore | MemberStore | RecipeStore

export const NotificationsHandlers = HttpApiBuilder.group(
  Api,
  "notifications",
  Effect.fn(function* (handlers) {
    const ports = yield* Effect.context<Ports>()
    const asMember = <A, E>(use: (member: MemberId) => Effect.Effect<A, E, Ports>) =>
      Effect.flatMap(CurrentMember, (member) => Effect.provideContext(use(member), ports))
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
