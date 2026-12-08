import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import type {
  EngagementStore,
  GroupStore,
  MemberId,
  MemberStore,
  NotificationStore,
  RecipeStore,
  ReportStore,
  TeaserCache,
} from "@recipe-dock/domain"
import {
  dismissReport,
  hideReportedContent,
  moderationQueue,
  moderationStatus,
  reportComment,
  reportRecipe,
  restoreReportedContent,
  suspendMember,
} from "@recipe-dock/domain"

import { Api, CurrentMember } from "../api.ts"

type Stores =
  | RecipeStore
  | EngagementStore
  | MemberStore
  | GroupStore
  | NotificationStore
  | ReportStore
  | TeaserCache

export const ModerationHandlers = HttpApiBuilder.group(
  Api,
  "moderation",
  Effect.fn(function* (handlers) {
    const ports = yield* Effect.context<Stores>()
    const asMember = <A, E>(use: (member: MemberId) => Effect.Effect<A, E, Stores>) =>
      Effect.flatMap(CurrentMember, (member) => Effect.provideContext(use(member), ports))

    return handlers
      .handle("reportRecipe", ({ params, payload }) =>
        asMember((member) => reportRecipe(member, params.recipeId, payload)),
      )
      .handle("reportComment", ({ params, payload }) =>
        asMember((member) => reportComment(member, params.commentId, payload)),
      )
      .handle("status", () => asMember((member) => moderationStatus(member)))
      .handle("queue", ({ query }) =>
        asMember((member) => moderationQueue(member, query.status === "all" ? "all" : "open")),
      )
      .handle("dismiss", ({ params }) =>
        asMember((member) => dismissReport(member, params.reportId)),
      )
      .handle("hide", ({ params, payload }) =>
        asMember((member) => hideReportedContent(member, params.reportId, payload.reason)),
      )
      .handle("restore", ({ params }) =>
        asMember((member) => restoreReportedContent(member, params.reportId)),
      )
      .handle("suspend", ({ params, payload }) =>
        asMember((member) => suspendMember(member, params.memberId, payload.reason)),
      )
  }),
)
