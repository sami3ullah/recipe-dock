import type { TotalTimeRange } from "@recipe-dock/domain/recipe-total-time"

export type FilteredRecipesScope =
  | { readonly kind: "accessible" }
  | { readonly kind: "favorites" }
  | { readonly kind: "public" }
  | { readonly kind: "group"; readonly groupId: string }
  | { readonly kind: "member"; readonly memberId: string }

export interface SearchKeyOptions {
  readonly query: string
  readonly groupId?: string | null
  readonly totalTime?: TotalTimeRange | null
}

/**
 * Centralised TanStack Query key factory.
 *
 * Keys are hierarchical `as const` tuples so prefix invalidation (e.g.
 * `queryKeys.recipes.all`, `queryKeys.groups.all`, `queryKeys.recipes.mine()`)
 * and exact cache lookups share a single source of truth.
 */
export const queryKeys = {
  me: {
    all: ["me"] as const,
    tags: () => ["me", "tags"] as const,
    dataExports: () => ["me", "data-exports"] as const,
  },
  members: {
    all: ["members"] as const,
    detail: (memberId: string) => ["members", memberId] as const,
    recipes: (memberId: string, totalTime: TotalTimeRange | null = null) =>
      ["members", memberId, "recipes", totalTime] as const,
    filteredRecipes: (memberId: string, paramsKey: string) =>
      ["members", memberId, "recipes", "filtered", paramsKey] as const,
  },
  recipes: {
    all: ["recipes"] as const,
    mine: () => ["recipes", "mine"] as const,
    mineList: (totalTime: TotalTimeRange | null = null) => ["recipes", "mine", totalTime] as const,
    mineFiltered: (paramsKey: string) => ["recipes", "mine", "filtered", paramsKey] as const,
    public: () => ["recipes", "public"] as const,
    publicList: (totalTime: TotalTimeRange | null = null) =>
      ["recipes", "public", totalTime] as const,
    publicFiltered: (paramsKey: string) => ["recipes", "public", "filtered", paramsKey] as const,
    favorites: () => ["recipes", "favorites"] as const,
    favoritesList: (totalTime: TotalTimeRange | null = null) =>
      ["recipes", "favorites", totalTime] as const,
    favoritesFiltered: (paramsKey: string) =>
      ["recipes", "favorites", "filtered", paramsKey] as const,
    deleted: () => ["recipes", "deleted"] as const,
    linkable: (query: string) => ["recipes", "linkable", query] as const,
    detail: (recipeId: string) => ["recipes", "detail", recipeId] as const,
    engagement: (recipeId: string) => ["recipes", "engagement", recipeId] as const,
    comments: (recipeId: string) => ["recipes", "comments", recipeId] as const,
    likers: (recipeId: string) => ["recipes", "likers", recipeId] as const,
    filtered: (scope: FilteredRecipesScope, paramsKey: string) => {
      if (scope.kind === "favorites")
        return ["recipes", "favorites", "filtered", paramsKey] as const
      if (scope.kind === "public") return ["recipes", "public", "filtered", paramsKey] as const
      if (scope.kind === "group") {
        return ["groups", "recipes", scope.groupId, "filtered", paramsKey] as const
      }
      if (scope.kind === "member") {
        return ["members", scope.memberId, "recipes", "filtered", paramsKey] as const
      }
      return ["recipes", "mine", "filtered", paramsKey] as const
    },
  },
  groups: {
    all: ["groups"] as const,
    mine: () => ["groups", "mine"] as const,
    detail: (groupId: string) => ["groups", "detail", groupId] as const,
    recipesAll: (groupId: string) => ["groups", "recipes", groupId] as const,
    recipes: (groupId: string, totalTime: TotalTimeRange | null = null) =>
      ["groups", "recipes", groupId, totalTime] as const,
    filteredRecipes: (groupId: string, paramsKey: string) =>
      ["groups", "recipes", groupId, "filtered", paramsKey] as const,
  },
  invites: {
    all: ["invites"] as const,
    detail: (inviteToken: string) => ["invites", inviteToken] as const,
  },
  notifications: {
    all: ["notifications"] as const,
  },
  search: {
    all: ["search"] as const,
    recipes: (options: SearchKeyOptions) =>
      [
        "search",
        "recipes",
        options.query,
        options.groupId ?? null,
        options.totalTime ?? null,
      ] as const,
    suggestions: (options: SearchKeyOptions) =>
      [
        "search",
        "suggestions",
        options.query,
        options.groupId ?? null,
        options.totalTime ?? null,
      ] as const,
  },
  moderation: {
    all: ["moderation"] as const,
    status: () => ["moderation", "status"] as const,
    queueAll: () => ["moderation", "queue"] as const,
    queue: (status: "open" | "all") => ["moderation", "queue", status] as const,
  },
  imports: {
    all: ["imports"] as const,
    mine: () => ["imports", "mine"] as const,
  },
  originals: {
    all: ["originals"] as const,
    detail: (originalId: string) => ["originals", originalId] as const,
  },
  quickFilters: {
    all: ["quick-filters"] as const,
  },
} as const
