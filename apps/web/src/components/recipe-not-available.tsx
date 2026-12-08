import { isNoAccess, isNotFound } from "../lib/api.ts"
import { EmptyState } from "./empty-state.tsx"

/**
 * The one neutral screen for a Recipe the Member may not see: it never says
 * whether it is someone's Draft, Private, deleted or never existed.
 */
export const RecipeNotAvailable = () => (
  <EmptyState technique="wait" title="This Recipe isn't available">
    It may have been changed or removed.
  </EmptyState>
)

/** A Group Recipe shared to Groups the Member isn't in. */
export const NoAccessToRecipe = () => (
  <EmptyState technique="wait" title="You don't have access to this Recipe">
    It's shared with a group you're not in. Ask its author for an invite.
  </EmptyState>
)

/** "Not available" or "no access" for a refused Recipe; a gentle retry for anything else. */
export const RecipeNotLoaded = ({ error }: { readonly error: unknown }) =>
  isNoAccess(error) ? (
    <NoAccessToRecipe />
  ) : error === null || isNotFound(error) ? (
    <RecipeNotAvailable />
  ) : (
    <EmptyState technique="wait" title="This Recipe didn't load">
      Please try again in a moment.
    </EmptyState>
  )
