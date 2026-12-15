import { Effect } from "effect"

import type { MemberId } from "@recipe-dock/domain"

import { CurrentMember } from "./api.ts"

/**
 * Captures the required ports once, returning a runner that executes a domain
 * use case as the signed-in `CurrentMember`: `asMember((member) => useCase(member, ...))`.
 */
export const makeMemberRunner = <R>() =>
  Effect.gen(function* () {
    const ports = yield* Effect.context<R>()
    return <A, E>(use: (member: MemberId) => Effect.Effect<A, E, R>) =>
      Effect.flatMap(CurrentMember, (member) => Effect.provideContext(use(member), ports))
  })
