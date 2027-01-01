export type FilteredRecipesScope =
  | { readonly kind: "accessible" }
  | { readonly kind: "favorites" }
  | { readonly kind: "public" }
  | { readonly kind: "group"; readonly groupId: string }
  | { readonly kind: "member"; readonly memberId: string }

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
  },
  recipes: {
    all: ["recipes"] as const,
    mine: () => ["recipes", "mine"] as const,
    public: () => ["recipes", "public"] as const,
    favorites: () => ["recipes", "favorites"] as const,
    deleted: () => ["recipes", "deleted"] as const,
    linkable: (query: string) => ["recipes", "linkable", query] as const,
    detail: (recipeId: string) => ["recipes", "detail", recipeId] as const,
    engagement: (recipeId: string) => ["recipes", "engagement", recipeId] as const,
    comments: (recipeId: string) => ["recipes", "comments", recipeId] as const,
    likers: (recipeId: string) => ["recipes", "likers", recipeId] as const,
    filtered: (scope: FilteredRecipesScope, paramsKey: string) => {
      switch (scope.kind) {
        case "accessible":
          return ["recipes", "mine", "filtered", paramsKey] as const
        case "favorites":
          return ["recipes", "favorites", "filtered", paramsKey] as const
        case "public":
          return ["recipes", "public", "filtered", paramsKey] as const
        case "group":
          return ["groups", "recipes", scope.groupId, "filtered", paramsKey] as const
        case "member":
          return ["members", scope.memberId, "recipes", "filtered", paramsKey] as const
        default: {
          const exhaustive: never = scope
          return exhaustive
        }
      }
    },
  },
  groups: {
    all: ["groups"] as const,
    mine: () => ["groups", "mine"] as const,
    detail: (groupId: string) => ["groups", "detail", groupId] as const,
    recipesAll: (groupId: string) => ["groups", "recipes", groupId] as const,
  },
  invites: {
    all: ["invites"] as const,
    detail: (inviteToken: string) => ["invites", inviteToken] as const,
  },
  notifications: {
    all: ["notifications"] as const,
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
