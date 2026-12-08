/**
 * The one rule for who may see a Recipe. Every API read goes through it.
 *
 * Later tickets add levels (a teaser for logged-out visitors, "not shared
 * with you" for an owner's own Linked Recipe) and conditions (Groups,
 * Deleted, Moderator-hidden, Account Deletion). "notAvailable" never says
 * which condition applied.
 *
 * Effect-free so the browser can import it without the Schema runtime.
 */
import type { MemberId } from "./member.ts"
import type { Recipe } from "./recipe.ts"

export type RecipeAccess = "full" | "notAvailable"

export const recipeAccess = (
  viewer: MemberId | null,
  recipe: Pick<Recipe, "ownerId" | "state" | "visibility" | "deletedAt">,
): RecipeAccess => {
  // Hidden everywhere, from its owner too: they see it only in Recently deleted.
  if (recipe.deletedAt !== null) return "notAvailable"
  if (viewer !== null && viewer === recipe.ownerId) return "full"
  if (recipe.state === "draft") return "notAvailable"
  return recipe.visibility === "public" && viewer !== null ? "full" : "notAvailable"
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
  viewer: MemberId | null,
  outer: Pick<Recipe, "ownerId">,
  linked: Pick<Recipe, "ownerId" | "state" | "visibility" | "deletedAt"> | null,
): LinkedRecipeAccess => {
  if (linked === null) return "plain"
  if (recipeAccess(viewer, linked) === "full") return "full"
  // Only a Recipe its owner can still open (so not a Deleted one) is "not shared".
  return linked.ownerId === outer.ownerId &&
    linked.state === "published" &&
    recipeAccess(linked.ownerId, linked) === "full"
    ? "notShared"
    : "plain"
}

/** How far each Visibility reaches. Groups (#39) sit between, by their own rule. */
const reach = { private: 0, public: 2 } as const

/**
 * True when everyone who may open `outer` may also open `linked`, so its
 * owner needn't be asked "share it too?".
 */
export const reachesAudienceOf = (
  linked: Pick<Recipe, "ownerId" | "state" | "visibility" | "deletedAt">,
  outer: Pick<Recipe, "ownerId" | "visibility">,
): boolean => {
  if (outer.visibility === null || outer.visibility === "private") {
    return recipeAccess(outer.ownerId, linked) === "full"
  }
  return (
    linked.state === "published" &&
    linked.visibility !== null &&
    reach[linked.visibility] >= reach[outer.visibility]
  )
}

export const isOwner = (viewer: MemberId, recipe: Pick<Recipe, "ownerId">) =>
  viewer === recipe.ownerId
