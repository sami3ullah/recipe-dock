import { Effect, Layer } from "effect"
import { HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"

import type { MemberId, PhotoStore, RecipeStore } from "@recipe-dock/domain"
import {
  AuthSession,
  confirmCoverPhoto,
  coverPhotoFile,
  createDraft,
  MemberStore,
  myRecipes,
  now,
  publishRecipe,
  requestCoverUpload,
  saveRecipe,
  tagSuggestions,
  viewRecipe,
} from "@recipe-dock/domain"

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

type UseCasePorts = RecipeStore | MemberStore | PhotoStore

/**
 * Runs a use case as the signed-in Member. The use cases read their ports
 * from context: they are captured once, when the handlers are built.
 */
const memberUseCases = Effect.map(
  Effect.context<UseCasePorts>(),
  (ports) =>
    <A, E>(use: (member: MemberId) => Effect.Effect<A, E, UseCasePorts>) =>
      Effect.flatMap(CurrentMember, (member) => Effect.provideContext(use(member), ports)),
)

const RecipesHandlers = HttpApiBuilder.group(
  Api,
  "recipes",
  Effect.fn(function* (handlers) {
    // The use cases read their ports from context: capture them once here.
    const asMember = yield* memberUseCases
    return handlers
      .handle("myRecipes", ({ query }) =>
        asMember((member) => myRecipes(member, query.cursor ?? null)),
      )
      .handle("myTags", () => asMember(tagSuggestions))
      .handle("create", ({ payload }) => asMember((member) => createDraft(member, payload)))
      .handle("get", ({ params }) => asMember((member) => viewRecipe(member, params.recipeId)))
      .handle("save", ({ params, payload }) =>
        asMember((member) =>
          saveRecipe(member, params.recipeId, payload.baseVersion, payload.content),
        ),
      )
      .handle("publish", ({ params, payload }) =>
        asMember((member) =>
          publishRecipe(member, params.recipeId, payload.baseVersion, payload.visibility),
        ),
      )
      .handle("coverPhoto", ({ params }) =>
        asMember((member) =>
          coverPhotoFile(member, params.recipeId, params.photoId, params.copy),
        ).pipe(
          Effect.map((file) =>
            HttpServerResponse.fromWeb(
              new Response(file.body, {
                headers: {
                  "content-type": file.contentType,
                  "content-length": String(file.size),
                  // A photo id never changes what it shows.
                  "cache-control": "private, max-age=31536000, immutable",
                },
              }),
            ),
          ),
        ),
      )
  }),
)

const PhotosHandlers = HttpApiBuilder.group(
  Api,
  "photos",
  Effect.fn(function* (handlers) {
    const asMember = yield* memberUseCases
    return handlers
      .handle("requestCoverUpload", ({ payload }) =>
        asMember((member) => requestCoverUpload(member, payload)),
      )
      .handle("confirmCover", ({ params }) =>
        asMember((member) => confirmCoverPhoto(member, params.photoId)),
      )
  }),
)

/** The whole `/api/*` HttpApi, still needing its ports. */
export const ApiLive = HttpApiBuilder.layer(Api).pipe(
  Layer.provide([SystemHandlers, MembersHandlers, RecipesHandlers, PhotosHandlers]),
  Layer.provide(AuthenticationLive),
  Layer.provide(HttpServer.layerServices),
)
