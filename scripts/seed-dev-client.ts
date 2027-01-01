import type {
  NewComment,
  NewGroup,
  ProfileChanges,
  RecipeContent,
  Visibility,
} from "@recipe-dock/domain"
import type { CountryCode } from "@recipe-dock/domain/country-codes"

export type RecipeContentPayload = typeof RecipeContent.Encoded
export type NewGroupPayload = typeof NewGroup.Encoded
export type ProfileChangesPayload = typeof ProfileChanges.Encoded
export type NewCommentPayload = typeof NewComment.Encoded

export interface PublishRecipePayload {
  readonly baseVersion: number
  readonly visibility: Visibility
  readonly groupIds?: ReadonlyArray<string>
}

export interface SeedMemberInput {
  readonly sub: string
  readonly name: string
  readonly email: string
  readonly country?: CountryCode
}

export interface SeedGroupSummary {
  readonly id: string
  readonly name: string
}

export interface SeedGroupDetail {
  readonly id: string
  readonly name: string
  readonly inviteToken: string
}

export interface SeedCreatedRecipe {
  readonly id: string
  readonly version: number
}

export interface SeedRecipeListItem {
  readonly id: string
  readonly title: string
  readonly ownerId: string
}

export interface SeedSession {
  readonly memberId: string
  readonly name: string
  readonly email: string
  readonly listMyGroups: () => Promise<ReadonlyArray<SeedGroupSummary>>
  readonly getGroup: (groupId: string) => Promise<SeedGroupDetail>
  readonly createGroup: (payload: NewGroupPayload) => Promise<SeedGroupDetail>
  readonly joinInvite: (inviteToken: string) => Promise<void>
  readonly listRecipes: () => Promise<ReadonlyArray<SeedRecipeListItem>>
  readonly createRecipe: (payload: RecipeContentPayload) => Promise<SeedCreatedRecipe>
  readonly publishRecipe: (recipeId: string, payload: PublishRecipePayload) => Promise<void>
  readonly favoriteRecipe: (recipeId: string) => Promise<void>
  readonly likeRecipe: (recipeId: string) => Promise<void>
  readonly countComments: (recipeId: string) => Promise<number>
  readonly createComment: (recipeId: string, payload: NewCommentPayload) => Promise<void>
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const expectString = (record: Record<string, unknown>, key: string, context: string): string => {
  const value = record[key]
  if (typeof value !== "string") throw new Error(`Expected string ${context}.${key}`)
  return value
}

const expectNumber = (record: Record<string, unknown>, key: string, context: string): number => {
  const value = record[key]
  if (typeof value !== "number") throw new Error(`Expected number ${context}.${key}`)
  return value
}

const parseGroupSummary = (raw: unknown): SeedGroupSummary => {
  if (!isRecord(raw)) throw new Error("Expected group summary object")
  return { id: expectString(raw, "id", "group"), name: expectString(raw, "name", "group") }
}

const parseGroupDetail = (raw: unknown): SeedGroupDetail => {
  if (!isRecord(raw)) throw new Error("Expected group detail object")
  return {
    id: expectString(raw, "id", "group"),
    name: expectString(raw, "name", "group"),
    inviteToken: expectString(raw, "inviteToken", "group"),
  }
}

const parseCreatedRecipe = (raw: unknown): SeedCreatedRecipe => {
  if (!isRecord(raw)) throw new Error("Expected created recipe object")
  return {
    id: expectString(raw, "id", "recipe"),
    version: expectNumber(raw, "version", "recipe"),
  }
}

const parseRecipeList = (raw: unknown): ReadonlyArray<SeedRecipeListItem> => {
  if (!isRecord(raw) || !Array.isArray(raw["items"])) {
    throw new Error("Expected { items: [...] } from /api/recipes")
  }
  return raw["items"].map((item) => {
    if (!isRecord(item)) throw new Error("Expected recipe list item object")
    return {
      id: expectString(item, "id", "recipe"),
      title: expectString(item, "title", "recipe"),
      ownerId: expectString(item, "ownerId", "recipe"),
    }
  })
}

export const createSession = async (
  baseUrl: string,
  secret: string,
  { sub, name, email, country }: SeedMemberInput,
): Promise<SeedSession> => {
  const res = await fetch(`${baseUrl}/api/auth/test/sign-in`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-test-signin-secret": secret,
      origin: baseUrl,
    },
    body: JSON.stringify({ sub, name, email }),
  })
  const signInText = await res.text()
  if (!res.ok) {
    throw new Error(`Sign-in failed for ${email} (HTTP ${res.status}): ${signInText}`)
  }
  const setCookies = res.headers.getSetCookie?.() ?? []
  const cookieHeader = setCookies.map((c) => c.split(";")[0]).join("; ")
  const signInJson: unknown = JSON.parse(signInText)
  if (!isRecord(signInJson)) throw new Error(`Unexpected sign-in response: ${signInText}`)
  const memberId = expectString(signInJson, "memberId", "signIn")

  const request = async (
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    body?: unknown,
  ): Promise<unknown> => {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        cookie: cookieHeader,
        origin: baseUrl,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const rawText = response.status === 204 ? "" : await response.text()
    if (!response.ok) {
      throw new Error(`${method} ${path} failed (HTTP ${response.status}): ${rawText}`)
    }
    return rawText === "" ? undefined : JSON.parse(rawText)
  }

  if (country !== undefined) {
    const profilePatch: ProfileChangesPayload = { displayName: name, country }
    await request("PATCH", "/api/me", profilePatch)
  }

  return {
    memberId,
    name,
    email,
    listMyGroups: async () => {
      const data = await request("GET", "/api/me/groups")
      if (!Array.isArray(data)) throw new Error("Expected array from /api/me/groups")
      return data.map(parseGroupSummary)
    },
    getGroup: async (groupId) => parseGroupDetail(await request("GET", `/api/groups/${groupId}`)),
    createGroup: async (payload) => parseGroupDetail(await request("POST", "/api/groups", payload)),
    joinInvite: async (inviteToken) => {
      await request("POST", `/api/invites/${inviteToken}/join`)
    },
    listRecipes: async () => parseRecipeList(await request("GET", "/api/recipes?pageSize=100")),
    createRecipe: async (payload) =>
      parseCreatedRecipe(await request("POST", "/api/recipes", payload)),
    publishRecipe: async (recipeId, payload) => {
      await request("POST", `/api/recipes/${recipeId}/publish`, payload)
    },
    favoriteRecipe: async (recipeId) => {
      await request("PUT", `/api/recipes/${recipeId}/favorite`)
    },
    likeRecipe: async (recipeId) => {
      await request("PUT", `/api/recipes/${recipeId}/like`)
    },
    countComments: async (recipeId) => {
      const data = await request("GET", `/api/recipes/${recipeId}/comments`)
      return Array.isArray(data) ? data.length : 0
    },
    createComment: async (recipeId, payload) => {
      await request("POST", `/api/recipes/${recipeId}/comments`, payload)
    },
  }
}
