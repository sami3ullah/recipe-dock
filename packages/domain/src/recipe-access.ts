/**
 * The one rule for who may see a Recipe, and who may change how it is
 * shared. Every API read goes through `recipeAccess`.
 *
 * Levels: "full"; "noAccess" for a signed-in Member outside every Group a
 * Group Recipe is shared to ("You don't have access to this Recipe"); and
 * "notAvailable", which never says why (Draft, Private, missing). Later
 * tickets add levels (a teaser for logged-out visitors, "not shared with
 * you" for an owner's own Linked Recipe) and conditions (Deleted,
 * Moderator-hidden, Account Deletion).
 *
 * Structural types, so the browser can pass its wire-format Recipes too.
 * Effect-free so the browser can import it without the Schema runtime.
 */

export type RecipeAccess = "full" | "teaser" | "noAccess" | "notAvailable"

/** What access reads from a Recipe. */
export interface AccessedRecipe {
  readonly ownerId: string
  readonly state: "draft" | "published"
  readonly visibility: "private" | "group" | "public" | null
  readonly groupIds: ReadonlyArray<string>
  readonly deletedAt: number | null
  readonly moderatorHiddenAt?: number | null
  readonly ownerSuspended?: boolean
}

const isModeratorHidden = (recipe: Pick<AccessedRecipe, "moderatorHiddenAt">) =>
  recipe.moderatorHiddenAt !== null && recipe.moderatorHiddenAt !== undefined

/**
 * How much of `recipe` the `viewer` (null when logged out) may see.
 * `viewerGroupIds` are the Groups the viewer is a member of.
 */
export const recipeAccess = (
  viewer: string | null,
  recipe: AccessedRecipe,
  viewerGroupIds: ReadonlyArray<string> = [],
): RecipeAccess => {
  // Hidden everywhere, from its owner too: they see it only in Recently deleted.
  if (recipe.deletedAt !== null) return "notAvailable"
  if (viewer !== null && viewer === recipe.ownerId) return "full"
  if (isModeratorHidden(recipe) || recipe.ownerSuspended === true) return "notAvailable"
  if (recipe.state === "draft") return "notAvailable"
  if (viewer === null) {
    return recipe.visibility === "public" ? "teaser" : "notAvailable"
  }
  if (recipe.visibility === "public") return "full"
  if (recipe.visibility === "group") {
    return recipe.groupIds.some((id) => viewerGroupIds.includes(id)) ? "full" : "noAccess"
  }
  return "notAvailable"
}

/**
 * How a viewer of a Recipe meets one of its Linked Recipes:
 *
 * - "full": the viewer may open it.
 * - "notShared": the outer Recipe's owner owns it and it is Published, but
 *   not shared with the viewer. The link stays and opens "This one hasn't
 *   been shared with you".
 * - "plain": anything else (someone else's Recipe the viewer can't see, a
 *   Draft, a Deleted or a purged Recipe). The viewer sees a plain
 *   Ingredient. Publishing or restoring it brings the link back.
 *
 * Built on `recipeAccess`, so every condition it learns (Groups, Deleted,
 * Moderator-hidden) reaches Linked Recipes too.
 */
export type LinkedRecipeAccess = "full" | "notShared" | "plain"

export const linkedRecipeAccess = (
  viewer: string | null,
  outer: Pick<AccessedRecipe, "ownerId">,
  linked: AccessedRecipe | null,
  viewerGroupIds: ReadonlyArray<string> = [],
): LinkedRecipeAccess => {
  if (linked === null) return "plain"
  if (recipeAccess(viewer, linked, viewerGroupIds) === "full") return "full"
  // A Moderator-hidden or suspended owner's Recipe disappears completely for non-owners.
  if (isModeratorHidden(linked) || linked.ownerSuspended === true) return "plain"
  // Only a Recipe its owner can still open (so not a Deleted one) is "not shared".
  return linked.ownerId === outer.ownerId &&
    linked.state === "published" &&
    recipeAccess(linked.ownerId, linked) === "full"
    ? "notShared"
    : "plain"
}

/**
 * True when everyone who may open `outer` may also open `linked`, so its
 * owner needn't be asked "share it too?".
 */
export const reachesAudienceOf = (
  linked: AccessedRecipe,
  outer: Pick<AccessedRecipe, "ownerId" | "visibility" | "groupIds">,
): boolean => {
  if (outer.visibility === null || outer.visibility === "private") {
    return recipeAccess(outer.ownerId, linked) === "full"
  }
  if (
    linked.deletedAt !== null ||
    linked.state !== "published" ||
    isModeratorHidden(linked) ||
    linked.ownerSuspended === true
  ) {
    return false
  }
  if (linked.visibility === "public") return true
  if (outer.visibility === "group" && linked.visibility === "group") {
    return outer.groupIds.every((id) => linked.groupIds.includes(id))
  }
  return false
}

export const isOwner = (viewer: string, recipe: Pick<AccessedRecipe, "ownerId">) =>
  viewer === recipe.ownerId

/** Only a Recipe's owner changes its Visibility or Groups; nobody shares it onward. */
export const canChangeSharing = (viewer: string, recipe: Pick<AccessedRecipe, "ownerId">) =>
  isOwner(viewer, recipe)

/**
 * The sharing left after `recipe` is taken out of `groupIds`. A Group Recipe
 * whose last Group goes away becomes Private and stays Published.
 */
export const withoutGroups = <Id extends string>(
  recipe: {
    readonly visibility: AccessedRecipe["visibility"]
    readonly groupIds: ReadonlyArray<Id>
  },
  groupIds: ReadonlyArray<string>,
): { visibility: AccessedRecipe["visibility"]; groupIds: Array<Id> } => {
  const remaining = recipe.groupIds.filter((id) => !groupIds.includes(id))
  const lastGone = recipe.visibility === "group" && remaining.length === 0
  return { visibility: lastGone ? "private" : recipe.visibility, groupIds: remaining }
}

/**
 * Why a sharing choice can't stand, or null if it can: Group Visibility
 * needs at least one Group, and a Private Recipe is shared to none.
 */
export const sharingProblem = (
  visibility: NonNullable<AccessedRecipe["visibility"]>,
  groupIds: ReadonlyArray<string>,
): string | null => {
  if (visibility === "group" && groupIds.length === 0) return "Choose at least one group"
  if (visibility === "private" && groupIds.length > 0) return "A private recipe isn't shared"
  return null
}

/**
 * Who loses access when a Published Recipe's Visibility or Groups are
 * narrowed, or null when the change widens or keeps the same audience.
 */
export type VisibilityNarrowing =
  | { readonly kind: "publicToPrivate" }
  | { readonly kind: "publicToGroup" }
  | { readonly kind: "groupToPrivate"; readonly removedGroupIds: ReadonlyArray<string> }
  | { readonly kind: "removedGroups"; readonly removedGroupIds: ReadonlyArray<string> }

export const visibilityNarrowing = (
  from: Pick<AccessedRecipe, "state" | "visibility" | "groupIds">,
  to: {
    readonly visibility: NonNullable<AccessedRecipe["visibility"]>
    readonly groupIds: ReadonlyArray<string>
  },
): VisibilityNarrowing | null => {
  if (from.state !== "published" || from.visibility === null) return null
  if (from.visibility === "public") {
    if (to.visibility === "private") return { kind: "publicToPrivate" }
    if (to.visibility === "group") return { kind: "publicToGroup" }
    return null
  }
  if (from.visibility === "group") {
    if (to.visibility === "private") {
      return { kind: "groupToPrivate", removedGroupIds: from.groupIds }
    }
    if (to.visibility === "group") {
      const removedGroupIds = from.groupIds.filter((id) => !to.groupIds.includes(id))
      return removedGroupIds.length > 0 ? { kind: "removedGroups", removedGroupIds } : null
    }
  }
  return null
}
