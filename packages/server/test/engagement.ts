/**
 * Engagement helpers for API tests: Likes, Favorites and Comments, sent as
 * the browser sends them.
 */
import type { setup } from "./harness.ts"
import { json } from "./recipes.ts"

type Api = ReturnType<typeof setup>

export interface EngagementJson {
  readonly likeCount: number
  readonly liked: boolean
  readonly favorited: boolean
  readonly commentCount: number
}

export interface CommentJson {
  readonly id: string
  readonly author: { readonly id: string; readonly displayName: string } | null
  readonly text: string | null
  readonly edited: boolean
  readonly deleted: boolean
  readonly createdAt: number
  readonly canEdit: boolean
  readonly canDelete: boolean
  readonly replies: ReadonlyArray<CommentJson>
}

export const engagement = ({ call }: Api, as: string, recipeId: string) =>
  call(`/api/recipes/${recipeId}/engagement`, { as })

export const like = ({ call }: Api, as: string, recipeId: string) =>
  call(`/api/recipes/${recipeId}/like`, { as, method: "PUT" })

export const unlike = ({ call }: Api, as: string, recipeId: string) =>
  call(`/api/recipes/${recipeId}/like`, { as, method: "DELETE" })

export const likers = ({ call }: Api, as: string, recipeId: string) =>
  call(`/api/recipes/${recipeId}/likers`, { as })

export const favorite = ({ call }: Api, as: string, recipeId: string) =>
  call(`/api/recipes/${recipeId}/favorite`, { as, method: "PUT" })

export const unfavorite = ({ call }: Api, as: string, recipeId: string) =>
  call(`/api/recipes/${recipeId}/favorite`, { as, method: "DELETE" })

export const favorites = ({ call }: Api, as: string, cursor?: string) =>
  call(`/api/me/favorites${cursor === undefined ? "" : `?cursor=${cursor}`}`, { as })

export const comments = ({ call }: Api, as: string, recipeId: string) =>
  call(`/api/recipes/${recipeId}/comments`, { as })

export const postComment = (
  { call }: Api,
  as: string,
  recipeId: string,
  text: string,
  parentId: string | null = null,
) => call(`/api/recipes/${recipeId}/comments`, { as, method: "POST", ...json({ text, parentId }) })

export const editComment = ({ call }: Api, as: string, commentId: string, text: string) =>
  call(`/api/comments/${commentId}`, { as, method: "PATCH", ...json({ text }) })

export const deleteComment = ({ call }: Api, as: string, commentId: string) =>
  call(`/api/comments/${commentId}`, { as, method: "DELETE" })

/** Posts a Comment as `as`, returning it. */
export const commentOn = async (
  api: Api,
  as: string,
  recipeId: string,
  text: string,
  parentId: string | null = null,
): Promise<CommentJson> => {
  const res = await postComment(api, as, recipeId, text, parentId)
  if (!res.ok) throw new Error(`comment failed: ${res.status} ${await res.text()}`)
  return res.json<CommentJson>()
}

/** The thread as `as` sees it. */
export const thread = async (api: Api, as: string, recipeId: string) => {
  const res = await comments(api, as, recipeId)
  if (!res.ok) throw new Error(`thread failed: ${res.status} ${await res.text()}`)
  return res.json<ReadonlyArray<CommentJson>>()
}

/** Likes, Favorite and Comment count as `as` sees them. */
export const engagementOf = async (api: Api, as: string, recipeId: string) => {
  const res = await engagement(api, as, recipeId)
  if (!res.ok) throw new Error(`engagement failed: ${res.status} ${await res.text()}`)
  return res.json<EngagementJson>()
}
