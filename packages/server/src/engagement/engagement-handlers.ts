import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import type {
  EngagementStore,
  GroupStore,
  MemberId,
  MemberStore,
  NotificationStore,
  RecipeStore,
} from "@recipe-dock/domain"
import {
  deleteComment,
  editComment,
  favoriteRecipe,
  likeRecipe,
  myFavorites,
  postComment,
  recipeComments,
  recipeLikers,
  unfavoriteRecipe,
  unlikeRecipe,
  viewEngagement,
} from "@recipe-dock/domain"

import { Api, CurrentMember } from "../api.ts"

type Ports = RecipeStore | MemberStore | EngagementStore | GroupStore | NotificationStore

export const EngagementHandlers = HttpApiBuilder.group(
  Api,
  "engagement",
  Effect.fn(function* (handlers) {
    // The use cases read their ports from context: capture them once here.
    const ports = yield* Effect.context<Ports>()
    const asMember = <A, E>(use: (member: MemberId) => Effect.Effect<A, E, Ports>) =>
      Effect.flatMap(CurrentMember, (member) => Effect.provideContext(use(member), ports))
    return handlers
      .handle("engagement", ({ params }) =>
        asMember((member) => viewEngagement(member, params.recipeId)),
      )
      .handle("like", ({ params }) => asMember((member) => likeRecipe(member, params.recipeId)))
      .handle("unlike", ({ params }) => asMember((member) => unlikeRecipe(member, params.recipeId)))
      .handle("likers", ({ params }) => asMember((member) => recipeLikers(member, params.recipeId)))
      .handle("favorite", ({ params }) =>
        asMember((member) => favoriteRecipe(member, params.recipeId)),
      )
      .handle("unfavorite", ({ params }) =>
        asMember((member) => unfavoriteRecipe(member, params.recipeId)),
      )
      .handle("myFavorites", ({ query }) =>
        asMember((member) => myFavorites(member, query.cursor ?? null, query.totalTime ?? null)),
      )
      .handle("comments", ({ params }) =>
        asMember((member) => recipeComments(member, params.recipeId)),
      )
      .handle("comment", ({ params, payload }) =>
        asMember((member) => postComment(member, params.recipeId, payload)),
      )
      .handle("editComment", ({ params, payload }) =>
        asMember((member) => editComment(member, params.commentId, payload.text)),
      )
      .handle("deleteComment", ({ params }) =>
        asMember((member) => deleteComment(member, params.commentId)),
      )
  }),
)
