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

export const isOwner = (viewer: MemberId, recipe: Pick<Recipe, "ownerId">) =>
  viewer === recipe.ownerId
