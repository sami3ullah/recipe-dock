import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import type {
  EngagementStore,
  GroupStore,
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

import { Api } from "../api.ts"
import { makeMemberRunner } from "../member-runner.ts"

type Ports = RecipeStore | MemberStore | EngagementStore | GroupStore | NotificationStore

export const EngagementHandlers = HttpApiBuilder.group(
  Api,
  "engagement",
  Effect.fn(function* (handlers) {
    const asMember = yield* makeMemberRunner<Ports>()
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
