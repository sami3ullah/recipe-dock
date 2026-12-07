import { Effect, Layer } from "effect"
import { HttpServer, HttpServerRequest } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"

import { AuthSession, MemberStore, now } from "@recipe-dock/domain"

import { Api, Authentication, CurrentMember } from "./api.ts"

const AuthenticationLive = Layer.effect(
  Authentication,
  Effect.gen(function* () {
    const auth = yield* AuthSession
    return Authentication.of((httpEffect) =>
      Effect.gen(function* () {
        const { source } = yield* HttpServerRequest.HttpServerRequest
        // Under HttpRouter.toWebHandler the source is always the Worker's Request.
        if (!(source instanceof Request)) return yield* Effect.die("expected a web Request")
        const memberId = yield* auth.currentMemberId(source)
        return yield* Effect.provideService(httpEffect, CurrentMember, memberId)
      }),
    )
  }),
)

const SystemHandlers = HttpApiBuilder.group(Api, "system", (handlers) =>
  handlers.handle("health", () => Effect.map(now, (time) => ({ status: "ok" as const, time }))),
)

const MembersHandlers = HttpApiBuilder.group(
  Api,
  "members",
  Effect.fn(function* (handlers) {
    const members = yield* MemberStore
    return handlers
      .handle("me", () =>
        Effect.gen(function* () {
          const memberId = yield* CurrentMember
          // A session whose Member is gone is not a usable sign-in.
          return yield* members.profile(memberId).pipe(Effect.orDie)
        }),
      )
      .handle("updateMe", ({ payload }) =>
        Effect.gen(function* () {
          const memberId = yield* CurrentMember
          return yield* members.updateProfile(memberId, payload).pipe(Effect.orDie)
        }),
      )
      .handle("profile", ({ params }) => members.profile(params.memberId))
  }),
)

/** The whole `/api/*` HttpApi, still needing its ports. */
export const ApiLive = HttpApiBuilder.layer(Api).pipe(
  Layer.provide([SystemHandlers, MembersHandlers]),
  Layer.provide(AuthenticationLive),
  Layer.provide(HttpServer.layerServices),
)
