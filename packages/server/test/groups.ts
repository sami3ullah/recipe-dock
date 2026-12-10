/**
 * Group helpers for API tests. Payloads are plain JSON as the browser sends them.
 */
import type { setup } from "./harness.ts"
import { json } from "./recipes.ts"

type Api = ReturnType<typeof setup>

export interface GroupMemberJson {
  readonly member: { readonly id: string; readonly displayName: string }
  readonly joinedAt: number
}

export interface GroupDetailJson {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly adminId: string
  readonly inviteToken: string
  readonly members: ReadonlyArray<GroupMemberJson>
}

/** POSTs `body` to `path` as `as`. */
export const post = ({ call }: Api, as: string, path: string, body?: unknown) =>
  call(path, { as, method: "POST", ...(body === undefined ? {} : json(body)) })

/** Creates a Group as `as`, returning it. */
export const createGroup = async (
  api: Api,
  as: string,
  name = "Khan family",
  description = "",
): Promise<GroupDetailJson> => {
  const res = await post(api, as, "/api/groups", { name, description })
  if (!res.ok) throw new Error(`create group failed: ${res.status} ${await res.text()}`)
  return res.json<GroupDetailJson>()
}

/** Joins through the invite link's token as `as`. */
export const join = (api: Api, as: string, token: string) =>
  post(api, as, `/api/invites/${token}/join`)

/** Joins, failing the test if refused. */
export const joined = async (api: Api, as: string, token: string) => {
  const res = await join(api, as, token)
  if (!res.ok) throw new Error(`join failed: ${res.status} ${await res.text()}`)
  return res.json<GroupDetailJson>()
}

/** Opens a Group's details as `as`. */
export const openGroup = ({ call }: Api, as: string, groupId: string) =>
  call(`/api/groups/${groupId}`, { as })

/** A Group's details as `as`, failing the test if refused. */
export const groupOf = async (api: Api, as: string, groupId: string) => {
  const res = await openGroup(api, as, groupId)
  if (!res.ok) throw new Error(`open group failed: ${res.status} ${await res.text()}`)
  return res.json<GroupDetailJson>()
}

/** The ids of the Recipes listed on a Group Page, in order. */
export const groupRecipeIds = async ({ call }: Api, as: string, groupId: string) => {
  const res = await call(`/api/groups/${groupId}/recipes`, { as })
  if (!res.ok) throw new Error(`group recipes failed: ${res.status} ${await res.text()}`)
  const page = await res.json<{ recipes: ReadonlyArray<{ recipe: { id: string } }> }>()
  return page.recipes.map(({ recipe }) => recipe.id)
}
