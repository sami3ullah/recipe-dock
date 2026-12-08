import { Effect, Layer } from "effect"
import { HttpServer, HttpServerRequest } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"

import type { MemberId, PhotoStore, RecipeStore } from "@recipe-dock/domain"
import {
  AuthSession,
  createDraft,
  deleteRecipe,
  deleteRecipeForever,
  linkableRecipes,
  linksToShare,
  MemberStore,
  myRecipes,
  now,
  publishRecipe,
  recentlyDeleted,
  restoreRecipe,
  saveRecipe,
  unpublishRecipe,
  viewRecipe,
} from "@recipe-dock/domain"

import { Api, Authentication, CurrentMember } from "./api.ts"
import { EngagementHandlers } from "./engagement/engagement-handlers.ts"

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

const RecipesHandlers = HttpApiBuilder.group(
  Api,
  "recipes",
  Effect.fn(function* (handlers) {
    // The use cases read their ports from context: capture them once here.
    const ports = yield* Effect.context<RecipeStore | MemberStore | PhotoStore>()
    const asMember = <A, E>(
      use: (member: MemberId) => Effect.Effect<A, E, RecipeStore | MemberStore | PhotoStore>,
    ) => Effect.flatMap(CurrentMember, (member) => Effect.provideContext(use(member), ports))
    return handlers
      .handle("myRecipes", ({ query }) =>
        asMember((member) => myRecipes(member, query.cursor ?? null)),
      )
      .handle("linkable", ({ query }) =>
        asMember((member) => linkableRecipes(member, query.q ?? "", query.cursor ?? null)),
      )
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
      .handle("unpublish", ({ params }) =>
        asMember((member) => unpublishRecipe(member, params.recipeId)),
      )
      .handle("delete", ({ params }) => asMember((member) => deleteRecipe(member, params.recipeId)))
      .handle("restore", ({ params }) =>
        asMember((member) => restoreRecipe(member, params.recipeId)),
      )
      .handle("recentlyDeleted", () => asMember((member) => recentlyDeleted(member)))
      .handle("deleteForever", ({ params }) =>
        asMember((member) => deleteRecipeForever(member, params.recipeId)),
      )
      .handle("linksToShare", ({ params }) =>
        asMember((member) => linksToShare(member, params.recipeId)),
      )
  }),
)

/** The whole `/api/*` HttpApi, still needing its ports. */
export const ApiLive = HttpApiBuilder.layer(Api).pipe(
  Layer.provide([SystemHandlers, MembersHandlers, RecipesHandlers, EngagementHandlers]),
  Layer.provide(AuthenticationLive),
  Layer.provide(HttpServer.layerServices),
)
