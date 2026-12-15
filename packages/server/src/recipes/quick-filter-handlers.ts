import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import {
  myQuickFilters,
  resetMyQuickFilters,
  saveMyQuickFilters,
  type QuickFilterStore,
} from "@recipe-dock/domain"

import { Api } from "../api.ts"
import { makeMemberRunner } from "../member-runner.ts"

const memberRunner = makeMemberRunner<QuickFilterStore>()

export const QuickFiltersHandlers = HttpApiBuilder.group(
  Api,
  "quickFilters",
  Effect.fn(function* (handlers) {
    const asMember = yield* memberRunner
    return handlers
      .handle("get", () => asMember((member) => myQuickFilters(member)))
      .handle("save", ({ payload }) =>
        asMember((member) => saveMyQuickFilters(member, payload.items)),
      )
      .handle("reset", () => asMember((member) => resetMyQuickFilters(member)))
  }),
)
