/**
 * The browser's one way to reach the server. Endpoint paths and wire types
 * come from the HttpApi contract through `import type`, so no Effect code
 * reaches the browser bundle and a wrong path fails `tsc`.
 *
 * Add an endpoint: add it to the contract in packages/server/src/api.ts, then
 * one `route<"group", "endpoint">(method, path)` line below.
 */
import type { FilterState } from "@recipe-dock/domain/recipe-filters"
import { serializeFiltersToSearchParams } from "@recipe-dock/domain/filter-url"
import type { TotalTimeRange } from "@recipe-dock/domain/recipe-total-time"
import type { Api } from "@recipe-dock/server/api"
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query"
import type { Schema } from "effect"
import type { HttpApi, HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

type Groups<A> = A extends HttpApi.HttpApi<infer _Id, infer G> ? G : never
type Endpoint<G extends string, E extends string> = HttpApiEndpoint.WithIdentifier<
  HttpApiGroup.Endpoints<HttpApiGroup.WithIdentifier<Groups<typeof Api>, G>>,
  E
>
// Endpoint schemas are stored wrapped; unwrap them to get the JSON wire types.
type Wire<S> =
  S extends Schema.toCodecJson<infer I>
    ? I["Encoded"]
    : S extends Schema.toCodecStringTree<infer I>
      ? I["Encoded"]
      : never

export type Success<G extends string, E extends string> = Wire<Endpoint<G, E>["~Success"]>

interface Req<G extends string, E extends string> {
  readonly params?: Wire<Endpoint<G, E>["~Params"]>
  readonly query?: Wire<Endpoint<G, E>["~Query"]>
  readonly payload?: Wire<Endpoint<G, E>["~Payload"]>
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`API ${status}`)
  }
}

export const isNotSignedIn = (error: unknown) => error instanceof ApiError && error.status === 401

export const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404

export const isRefused = (error: unknown) => error instanceof ApiError && error.status === 400

/** A Group Recipe the Member isn't in any Group of: "You don't have access to this Recipe". */
export const isNoAccess = (error: unknown) => error instanceof ApiError && error.status === 403

export interface AccountSuspendedInfo {
  readonly reason: string
  readonly suspendedAt: number
  readonly removeAt: number
}

/** Returns the suspension details when the server answered 403 AccountSuspended, else undefined. */
export const suspendedOf = (error: unknown): AccountSuspendedInfo | undefined => {
  if (!(error instanceof ApiError) || error.status !== 403) return undefined
  const { body } = error
  if (
    typeof body !== "object" ||
    body === null ||
    !("_tag" in body) ||
    body["_tag"] !== "AccountSuspended" ||
    !("reason" in body) ||
    typeof body["reason"] !== "string" ||
    !("suspendedAt" in body) ||
    typeof body["suspendedAt"] !== "number" ||
    !("removeAt" in body) ||
    typeof body["removeAt"] !== "number"
  ) {
    return undefined
  }
  return {
    reason: body["reason"],
    suspendedAt: body["suspendedAt"],
    removeAt: body["removeAt"],
  }
}

export interface AccountPendingDeletionInfo {
  readonly deletionScheduledAt: number
  readonly eraseAt: number
}

/** Returns deletion details when the server answered 403 AccountPendingDeletion, else undefined. */
export const pendingDeletionOf = (error: unknown): AccountPendingDeletionInfo | undefined => {
  if (!(error instanceof ApiError) || error.status !== 403) return undefined
  const { body } = error
  if (
    typeof body !== "object" ||
    body === null ||
    !("_tag" in body) ||
    body["_tag"] !== "AccountPendingDeletion" ||
    !("deletionScheduledAt" in body) ||
    typeof body["deletionScheduledAt"] !== "number" ||
    !("eraseAt" in body) ||
    typeof body["eraseAt"] !== "number"
  ) {
    return undefined
  }
  return {
    deletionScheduledAt: body["deletionScheduledAt"],
    eraseAt: body["eraseAt"],
  }
}

type Failure<G extends string, E extends string> = Wire<Endpoint<G, E>["~Error"]>

/** The error body when `error` is the endpoint's tagged failure `tag`, else undefined. */
export const failureOf = <G extends string, E extends string, T extends string>(
  error: unknown,
  tag: T,
): Extract<Failure<G, E>, { readonly _tag: T }> | undefined => {
  if (!(error instanceof ApiError)) return undefined
  const { body } = error
  if (typeof body !== "object" || body === null || !("_tag" in body) || body["_tag"] !== tag) {
    return undefined
  }
  // The network boundary: the server encoded this body from the same schema.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return body as Extract<Failure<G, E>, { readonly _tag: T }>
}

const send = async (method: string, url: string, payload?: unknown): Promise<unknown> => {
  const res = await fetch(url, {
    method,
    credentials: "same-origin",
    ...(payload === undefined
      ? {}
      : { headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }),
  })
  const body: unknown = res.status === 204 ? undefined : await res.json().catch(() => undefined)
  if (!res.ok) throw new ApiError(res.status, body)
  return body
}

const searchOf = (query: object) => {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === "string") {
      params.append(key, value)
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === "string") params.append(key, item)
      }
    }
  }
  const qs = params.toString()
  return qs === "" ? "" : `?${qs}`
}

const route =
  <G extends string, E extends string>(
    method: Endpoint<G, E>["method"],
    path: Endpoint<G, E>["path"],
  ) =>
  async (req: Req<G, E> = {}): Promise<Success<G, E>> => {
    const params: Record<string, unknown> = req.params ?? {}
    let url = path.replace(/:(\w+)/g, (_, key: string) => encodeURIComponent(String(params[key])))
    if (typeof req.query === "object" && req.query !== null) url += searchOf(req.query)
    // The network boundary: the server encodes this body from the same schema.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return (await send(method, url, req.payload)) as Success<G, E>
  }

export const api = {
  members: {
    me: route<"members", "me">("GET", "/api/me"),
    updateMe: route<"members", "updateMe">("PATCH", "/api/me"),
    deleteAccount: route<"members", "deleteAccount">("POST", "/api/me/delete-account"),
    profile: route<"members", "profile">("GET", "/api/members/:memberId"),
    recipes: route<"members", "recipes">("GET", "/api/members/:memberId/recipes"),
  },
  dataExports: {
    request: route<"dataExports", "request">("POST", "/api/me/data-exports"),
    list: route<"dataExports", "list">("GET", "/api/me/data-exports"),
  },
  accountRestore: {
    restore: route<"accountRestore", "restore">("POST", "/api/me/restore-account"),
  },
  recipes: {
    list: route<"recipes", "list">("GET", "/api/recipes"),
    myRecipes: route<"recipes", "myRecipes">("GET", "/api/me/recipes"),
    publicFeed: route<"recipes", "publicFeed">("GET", "/api/public-feed"),
    create: route<"recipes", "create">("POST", "/api/recipes"),
    get: route<"recipes", "get">("GET", "/api/recipes/:recipeId"),
    save: route<"recipes", "save">("PUT", "/api/recipes/:recipeId"),
    confirmOriginal: route<"recipes", "confirmOriginal">(
      "POST",
      "/api/recipes/:recipeId/confirm-original",
    ),
    resolveSpot: route<"recipes", "resolveSpot">(
      "POST",
      "/api/recipes/:recipeId/spots/:spotId/resolve",
    ),
    publish: route<"recipes", "publish">("POST", "/api/recipes/:recipeId/publish"),
    unpublish: route<"recipes", "unpublish">("POST", "/api/recipes/:recipeId/unpublish"),
    delete: route<"recipes", "delete">("DELETE", "/api/recipes/:recipeId"),
    restore: route<"recipes", "restore">("POST", "/api/recipes/:recipeId/restore"),
    recentlyDeleted: route<"recipes", "recentlyDeleted">("GET", "/api/me/recently-deleted"),
    deleteForever: route<"recipes", "deleteForever">(
      "DELETE",
      "/api/me/recently-deleted/:recipeId",
    ),
    linkable: route<"recipes", "linkable">("GET", "/api/me/linkable-recipes"),
    linksToShare: route<"recipes", "linksToShare">("GET", "/api/recipes/:recipeId/links-to-share"),
    myTags: route<"recipes", "myTags">("GET", "/api/me/tags"),
  },
  search: {
    recipes: route<"search", "recipes">("GET", "/api/search"),
    suggestions: route<"search", "suggestions">("GET", "/api/search/suggestions"),
  },
  quickFilters: {
    get: route<"quickFilters", "get">("GET", "/api/quick-filters"),
    save: route<"quickFilters", "save">("PUT", "/api/quick-filters"),
    reset: route<"quickFilters", "reset">("DELETE", "/api/quick-filters"),
  },
  photos: {
    requestCoverUpload: route<"photos", "requestCoverUpload">("POST", "/api/photos/covers"),
    confirmCover: route<"photos", "confirmCover">("POST", "/api/photos/covers/:photoId/confirm"),
  },
  groups: {
    myGroups: route<"groups", "myGroups">("GET", "/api/me/groups"),
    create: route<"groups", "create">("POST", "/api/groups"),
    get: route<"groups", "get">("GET", "/api/groups/:groupId"),
    recipes: route<"groups", "recipes">("GET", "/api/groups/:groupId/recipes"),
    update: route<"groups", "update">("PATCH", "/api/groups/:groupId"),
    delete: route<"groups", "delete">("POST", "/api/groups/:groupId/delete"),
    leave: route<"groups", "leave">("POST", "/api/groups/:groupId/leave"),
    removeMember: route<"groups", "removeMember">(
      "POST",
      "/api/groups/:groupId/members/:memberId/remove",
    ),
    makeAdmin: route<"groups", "makeAdmin">(
      "POST",
      "/api/groups/:groupId/members/:memberId/make-admin",
    ),
    resetInvite: route<"groups", "resetInvite">("POST", "/api/groups/:groupId/invite/reset"),
    removeRecipe: route<"groups", "removeRecipe">(
      "POST",
      "/api/groups/:groupId/recipes/:recipeId/remove",
    ),
    join: route<"groups", "join">("POST", "/api/invites/:inviteToken/join"),
  },
  invites: {
    get: route<"invites", "get">("GET", "/api/invites/:inviteToken"),
  },
  engagement: {
    get: route<"engagement", "engagement">("GET", "/api/recipes/:recipeId/engagement"),
    like: route<"engagement", "like">("PUT", "/api/recipes/:recipeId/like"),
    unlike: route<"engagement", "unlike">("DELETE", "/api/recipes/:recipeId/like"),
    likers: route<"engagement", "likers">("GET", "/api/recipes/:recipeId/likers"),
    favorite: route<"engagement", "favorite">("PUT", "/api/recipes/:recipeId/favorite"),
    unfavorite: route<"engagement", "unfavorite">("DELETE", "/api/recipes/:recipeId/favorite"),
    myFavorites: route<"engagement", "myFavorites">("GET", "/api/me/favorites"),
    comments: route<"engagement", "comments">("GET", "/api/recipes/:recipeId/comments"),
    comment: route<"engagement", "comment">("POST", "/api/recipes/:recipeId/comments"),
    editComment: route<"engagement", "editComment">("PATCH", "/api/comments/:commentId"),
    deleteComment: route<"engagement", "deleteComment">("DELETE", "/api/comments/:commentId"),
  },
  notifications: {
    list: route<"notifications", "list">("GET", "/api/me/notifications"),
    unreadCount: route<"notifications", "unreadCount">("GET", "/api/me/notifications/unread-count"),
    markAllRead: route<"notifications", "markAllRead">("POST", "/api/me/notifications/read-all"),
    markRead: route<"notifications", "markRead">(
      "POST",
      "/api/me/notifications/:notificationId/read",
    ),
  },
  moderation: {
    reportRecipe: route<"moderation", "reportRecipe">("POST", "/api/recipes/:recipeId/reports"),
    reportComment: route<"moderation", "reportComment">("POST", "/api/comments/:commentId/reports"),
    status: route<"moderation", "status">("GET", "/api/moderation/status"),
    queue: route<"moderation", "queue">("GET", "/api/moderation/queue"),
    dismiss: route<"moderation", "dismiss">("POST", "/api/moderation/reports/:reportId/dismiss"),
    hide: route<"moderation", "hide">("POST", "/api/moderation/reports/:reportId/hide"),
    restore: route<"moderation", "restore">("POST", "/api/moderation/reports/:reportId/restore"),
    suspend: route<"moderation", "suspend">("POST", "/api/moderation/members/:memberId/suspend"),
  },
  imports: {
    requestOriginalPhotoUpload: route<"imports", "requestOriginalPhotoUpload">(
      "POST",
      "/api/photos/originals",
    ),
    confirmOriginalPhoto: route<"imports", "confirmOriginalPhoto">(
      "POST",
      "/api/photos/originals/:photoId/confirm",
    ),
    create: route<"imports", "create">("POST", "/api/imports"),
    list: route<"imports", "list">("GET", "/api/me/imports"),
    get: route<"imports", "get">("GET", "/api/imports/:importId"),
    cancel: route<"imports", "cancel">("POST", "/api/imports/:importId/cancel"),
    retry: route<"imports", "retry">("POST", "/api/imports/:importId/retry"),
    dismiss: route<"imports", "dismiss">("POST", "/api/imports/:importId/dismiss"),
    typeItMyself: route<"imports", "typeItMyself">("POST", "/api/imports/:importId/type-it-myself"),
    getOriginal: route<"imports", "getOriginal">("GET", "/api/originals/:originalId"),
    deleteOriginal: route<"imports", "deleteOriginal">("DELETE", "/api/originals/:originalId"),
    importAgain: route<"imports", "importAgain">("POST", "/api/originals/:originalId/import-again"),
  },
  /** Better Auth owns `/api/auth/*`; these are the only calls the app makes to it. */
  auth: {
    signInWithGoogle: async (returnTo: string) => {
      const body = await send("POST", "/api/auth/sign-in/social", {
        provider: "google",
        callbackURL: returnTo,
        errorCallbackURL: "/sign-in?error=google",
      })
      if (typeof body !== "object" || body === null || !("url" in body)) {
        throw new ApiError(500, body)
      }
      window.location.assign(String(body.url))
    },
    /** Ends the Member's sessions on every device, then clears this device's cookie. */
    signOut: async () => {
      await send("POST", "/api/auth/revoke-sessions", {})
      await send("POST", "/api/auth/sign-out", {})
    },
  },
}

export const meQuery = queryOptions({
  queryKey: ["me"] as const,
  queryFn: () => api.members.me(),
  staleTime: 60_000,
})

export const memberProfileQuery = (memberId: string) =>
  queryOptions({
    queryKey: ["members", memberId] as const,
    queryFn: () => api.members.profile({ params: { memberId } }),
    staleTime: 60_000,
  })

/** A Member Profile's visible Published Recipes, a page at a time. */
export const memberRecipesQuery = (memberId: string, totalTime: TotalTimeRange | null = null) =>
  infiniteQueryOptions({
    queryKey: ["members", memberId, "recipes", totalTime] as const,
    queryFn: ({ pageParam }) =>
      api.members.recipes({
        params: { memberId },
        query: {
          ...(pageParam === null ? {} : { cursor: pageParam }),
          ...(totalTime === null ? {} : { totalTime }),
        },
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  })

export type RecipeDetail = Success<"recipes", "get">
export type Recipe = RecipeDetail["recipe"]
export type RecipeContent = Wire<Endpoint<"recipes", "create">["~Payload"]>
export type RecipeSummary = Success<"recipes", "myRecipes">["recipes"][number]
export type Visibility = NonNullable<Recipe["visibility"]>
export type MarkedSpot = NonNullable<Recipe["markedSpots"]>[number]
export type Original = NonNullable<RecipeDetail["original"]>
type WireStep = RecipeContent["steps"][number]
export type Tip = NonNullable<WireStep["tips"]>[number]
export type Step = Omit<WireStep, "tips" | "disabledTimers"> & {
  readonly tips: ReadonlyArray<Tip>
  readonly disabledTimers: ReadonlyArray<number>
}
/** Content with every list present. The wire leaves the newer lists optional for older clients. */
export type EditorContent = Omit<Required<RecipeContent>, "steps"> & {
  readonly steps: ReadonlyArray<Step>
}

/** Fills in what an older Recipe or client left out. */
export const editorContentOf = (content: RecipeContent): EditorContent => ({
  title: content.title,
  description: content.description,
  yield: content.yield,
  totalTime: content.totalTime,
  prepMinutes: content.prepMinutes ?? null,
  cookMinutes: content.cookMinutes ?? null,
  ingredientSections: content.ingredientSections,
  ingredients: content.ingredients,
  steps: content.steps.map((step) => ({
    ...step,
    tips: step.tips ?? [],
    disabledTimers: step.disabledTimers ?? [],
  })),
  tips: content.tips ?? [],
  mealTypes: content.mealTypes ?? [],
  cuisines: content.cuisines ?? [],
  foodCategories: content.foodCategories ?? [],
  tags: content.tags ?? [],
  coverPhotoId: content.coverPhotoId ?? null,
})

/** One copy of a Recipe's Cover Photo. The URL never changes what it shows, so browsers cache it. */
export const coverPhotoUrl = (recipeId: string, photoId: string, copy: "large" | "small") =>
  `/api/recipes/${encodeURIComponent(recipeId)}/cover/${encodeURIComponent(photoId)}/${copy}`

/** The Tags the editor offers this Member. */
export const tagSuggestionsQuery = queryOptions({
  queryKey: ["me", "tags"] as const,
  queryFn: () => api.recipes.myTags(),
  staleTime: 60_000,
})

/** My Recipes, a page at a time. */
export const myRecipesQuery = (totalTime: TotalTimeRange | null = null) =>
  infiniteQueryOptions({
    queryKey: ["recipes", "mine", totalTime] as const,
    queryFn: ({ pageParam }) =>
      api.recipes.myRecipes({
        query: {
          ...(pageParam === null ? {} : { cursor: pageParam }),
          ...(totalTime === null ? {} : { totalTime }),
        },
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  })

export type PublicFeedRecipe = Success<"recipes", "publicFeed">["recipes"][number]

/** The Public Feed on Explore, newest to become Public first, a page at a time. */
export const publicFeedQuery = (totalTime: TotalTimeRange | null = null) =>
  infiniteQueryOptions({
    queryKey: ["recipes", "public", totalTime] as const,
    queryFn: ({ pageParam }) =>
      api.recipes.publicFeed({
        query: {
          ...(pageParam === null ? {} : { cursor: pageParam }),
          ...(totalTime === null ? {} : { totalTime }),
        },
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  })

export type DeletedRecipe = Success<"recipes", "recentlyDeleted">["recipes"][number]

/** The Member's Recently deleted list. */
export const recentlyDeletedQuery = queryOptions({
  queryKey: ["recipes", "deleted"] as const,
  queryFn: () => api.recipes.recentlyDeleted(),
})

export type LinkedRecipe = RecipeDetail["linkedRecipes"][number]

/** What "Link a recipe" offers for `query`, a page at a time. */
export const linkableRecipesQuery = (query: string) =>
  infiniteQueryOptions({
    queryKey: ["recipes", "linkable", query] as const,
    queryFn: ({ pageParam }) =>
      api.recipes.linkable({
        query: { q: query, ...(pageParam === null ? {} : { cursor: pageParam }) },
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  })

export type GroupSummary = Success<"groups", "myGroups">[number]
export type GroupDetail = Success<"groups", "get">
export type SharedRecipe = Success<"groups", "recipes">["recipes"][number]

/** The Groups tab: the Member's Groups. Also the choices in the Visibility picker. */
export const myGroupsQuery = queryOptions({
  queryKey: ["groups", "mine"] as const,
  queryFn: () => api.groups.myGroups(),
})

export const groupQuery = (groupId: string) =>
  queryOptions({
    queryKey: ["groups", "detail", groupId] as const,
    queryFn: () => api.groups.get({ params: { groupId } }),
  })

/** A Group Page's Recipes, newest shared first, a page at a time. */
export const groupRecipesQuery = (groupId: string, totalTime: TotalTimeRange | null = null) =>
  infiniteQueryOptions({
    queryKey: ["groups", "recipes", groupId, totalTime] as const,
    queryFn: ({ pageParam }) =>
      api.groups.recipes({
        params: { groupId },
        query: {
          ...(pageParam === null ? {} : { cursor: pageParam }),
          ...(totalTime === null ? {} : { totalTime }),
        },
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  })

export const inviteQuery = (inviteToken: string) =>
  queryOptions({
    queryKey: ["invites", inviteToken] as const,
    queryFn: () => api.invites.get({ params: { inviteToken } }),
    retry: false,
  })
export const recipeQuery = (recipeId: string) =>
  queryOptions({
    queryKey: ["recipes", "detail", recipeId] as const,
    queryFn: () => api.recipes.get({ params: { recipeId } }),
  })

export type Engagement = Success<"engagement", "engagement">
export type CommentView = Success<"engagement", "comments">[number]

export const engagementQuery = (recipeId: string) =>
  queryOptions({
    queryKey: ["recipes", "engagement", recipeId] as const,
    queryFn: () => api.engagement.get({ params: { recipeId } }),
  })

export const commentsQuery = (recipeId: string) =>
  queryOptions({
    queryKey: ["recipes", "comments", recipeId] as const,
    queryFn: () => api.engagement.comments({ params: { recipeId } }),
  })

export const likersQuery = (recipeId: string) =>
  queryOptions({
    queryKey: ["recipes", "likers", recipeId] as const,
    queryFn: () => api.engagement.likers({ params: { recipeId } }),
  })

/** The Favorites tab, a page at a time, most recently favorited first. */
export const favoritesQuery = (totalTime: TotalTimeRange | null = null) =>
  infiniteQueryOptions({
    queryKey: ["recipes", "favorites", totalTime] as const,
    queryFn: ({ pageParam }) =>
      api.engagement.myFavorites({
        query: {
          ...(pageParam === null ? {} : { cursor: pageParam }),
          ...(totalTime === null ? {} : { totalTime }),
        },
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  })

export type NotificationPage = Success<"notifications", "list">
export type NotificationItem = NotificationPage["notifications"][number]

/** The Member's Notifications, newest bumped first. */
export const notificationsQuery = queryOptions({
  queryKey: ["notifications"] as const,
  queryFn: () => api.notifications.list(),
})

export type SearchResult = Success<"search", "recipes">["recipes"][number]
export type SearchSuggestions = Success<"search", "suggestions">

/** Ranked search results, a page at a time. */
export const searchRecipesQuery = (options: {
  readonly query: string
  readonly groupId?: string | null
  readonly totalTime?: TotalTimeRange | null
}) =>
  infiniteQueryOptions({
    queryKey: [
      "search",
      "recipes",
      options.query,
      options.groupId ?? null,
      options.totalTime ?? null,
    ] as const,
    queryFn: ({ pageParam }) =>
      api.search.recipes({
        query: {
          q: options.query,
          ...(options.groupId ? { groupId: options.groupId } : {}),
          ...(options.totalTime ? { totalTime: options.totalTime } : {}),
          ...(pageParam === null ? {} : { cursor: pageParam }),
        },
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    enabled: options.query.trim() !== "",
  })

/** Live suggestions while typing in search. */
export const searchSuggestionsQuery = (options: {
  readonly query: string
  readonly groupId?: string | null
  readonly totalTime?: TotalTimeRange | null
}) =>
  queryOptions({
    queryKey: [
      "search",
      "suggestions",
      options.query,
      options.groupId ?? null,
      options.totalTime ?? null,
    ] as const,
    queryFn: () =>
      api.search.suggestions({
        query: {
          q: options.query,
          ...(options.groupId ? { groupId: options.groupId } : {}),
          ...(options.totalTime ? { totalTime: options.totalTime } : {}),
        },
      }),
    enabled: options.query.trim() !== "",
    staleTime: 15_000,
  })

export type ReportQueueItem = Success<"moderation", "queue">[number]

/** Whether the signed-in Member is a Moderator (never shown on public profiles). */
export const moderationStatusQuery = queryOptions({
  queryKey: ["moderation", "status"] as const,
  queryFn: () => api.moderation.status(),
  staleTime: 60_000,
})

/** The Moderator queue, filtered to open Reports or all Reports. */
export const moderationQueueQuery = (status: "open" | "all") =>
  queryOptions({
    queryKey: ["moderation", "queue", status] as const,
    queryFn: () => api.moderation.queue({ query: { status } }),
  })

export type ImportView = Success<"imports", "list">[number]
export type OriginalView = Success<"imports", "getOriginal">

/** The Member's Imports, newest first. */
export const myImportsQuery = queryOptions({
  queryKey: ["imports", "mine"] as const,
  queryFn: () => api.imports.list(),
})

/** An owner-only Original (photos or text). */
export const originalQuery = (originalId: string) =>
  queryOptions({
    queryKey: ["originals", originalId] as const,
    queryFn: () => api.imports.getOriginal({ params: { originalId } }),
    retry: false,
  })

/** One photo from an owner-only Original. */
export const originalPhotoUrl = (originalId: string, photoId: string) =>
  `/api/originals/${encodeURIComponent(originalId)}/photos/${encodeURIComponent(photoId)}`

export type DataExportView = Success<"dataExports", "list">[number]

/** The Member's Data Export requests, newest first. Works for suspended Members too. */
export const dataExportsQuery = queryOptions({
  queryKey: ["me", "data-exports"] as const,
  queryFn: () => api.dataExports.list(),
})

export type FilteredRecipesResponse = Success<"recipes", "list">
export type FilteredRecipeSummary = FilteredRecipesResponse["items"][number]
export type QuickFiltersResponse = Success<"quickFilters", "get">

export type FilteredRecipesScope =
  | { readonly kind: "accessible" }
  | { readonly kind: "favorites" }
  | { readonly kind: "public" }
  | { readonly kind: "group"; readonly groupId: string }
  | { readonly kind: "member"; readonly memberId: string }

const filteredQueryKey = (scope: FilteredRecipesScope, key: string) => {
  if (scope.kind === "favorites") return ["recipes", "favorites", "filtered", key] as const
  if (scope.kind === "public") return ["recipes", "public", "filtered", key] as const
  if (scope.kind === "group") return ["groups", "recipes", scope.groupId, "filtered", key] as const
  if (scope.kind === "member") {
    return ["members", scope.memberId, "recipes", "filtered", key] as const
  }
  return ["recipes", "mine", "filtered", key] as const
}

/** Recipes in the given scope matching structured filters and pagination. */
export const filteredRecipesQuery = (
  filters: FilterState,
  page: number,
  scope: FilteredRecipesScope = { kind: "accessible" },
  pageSize = 24,
) => {
  const params = serializeFiltersToSearchParams(filters)
  params.set("page", String(page))
  params.set("pageSize", String(pageSize))
  const key = params.toString()
  return queryOptions({
    queryKey: filteredQueryKey(scope, key),
    queryFn: () =>
      api.recipes.list({
        query: {
          ...(scope.kind === "accessible" ? {} : { scope: scope.kind }),
          ...(scope.kind === "group" ? { groupId: scope.groupId } : {}),
          ...(scope.kind === "member" ? { memberId: scope.memberId } : {}),
          ...(filters.search.trim() ? { q: filters.search.trim() } : {}),
          ...(filters.time ? { maxTime: filters.time } : {}),
          ...(filters.mealType.length > 0 ? { mealType: params.getAll("mealType") } : {}),
          ...(filters.cuisine.length > 0 ? { cuisine: params.getAll("cuisine") } : {}),
          ...(filters.foodCategory.length > 0
            ? { foodCategory: params.getAll("foodCategory") }
            : {}),
          ...(filters.tag.length > 0 ? { tag: params.getAll("tag") } : {}),
          page: String(page),
          pageSize: String(pageSize),
        },
      }),
    placeholderData: (previousData) => previousData,
  })
}

/** Per-Member pinned Quick Filters (auto-cleans orphaned pinned Tags on the server). */
export const quickFiltersQuery = queryOptions({
  queryKey: ["quick-filters"] as const,
  queryFn: () => api.quickFilters.get(),
})
