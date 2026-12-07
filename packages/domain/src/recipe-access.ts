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

export type RecipeAccess = "full" | "noAccess" | "notAvailable"

/** What access reads from a Recipe. */
export interface AccessedRecipe {
  readonly ownerId: string
  readonly state: "draft" | "published"
  readonly visibility: "private" | "group" | "public" | null
  readonly groupIds: ReadonlyArray<string>
}

/**
 * How much of `recipe` the `viewer` (null when logged out) may see.
 * `viewerGroupIds` are the Groups the viewer is a member of.
 */
export const recipeAccess = (
  viewer: string | null,
  recipe: AccessedRecipe,
  viewerGroupIds: ReadonlyArray<string> = [],
): RecipeAccess => {
  if (viewer !== null && viewer === recipe.ownerId) return "full"
  if (recipe.state === "draft" || viewer === null) return "notAvailable"
  if (recipe.visibility === "public") return "full"
  if (recipe.visibility === "group") {
    return recipe.groupIds.some((id) => viewerGroupIds.includes(id)) ? "full" : "noAccess"
  }
  return "notAvailable"
}

export const isOwner = (viewer: string, recipe: Pick<AccessedRecipe, "ownerId">) =>
  viewer === recipe.ownerId

/** Only a Recipe's owner changes its Visibility or Groups; nobody shares it onward. */
export const canChangeSharing = isOwner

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
