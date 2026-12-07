import { isNotFound } from "../lib/api.ts"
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

/** "Not available" for a refused Recipe; a gentle retry for anything else. */
export const RecipeNotLoaded = ({ error }: { readonly error: unknown }) =>
  error === null || isNotFound(error) ? (
    <RecipeNotAvailable />
  ) : (
    <EmptyState technique="wait" title="This Recipe didn't load">
      Please try again in a moment.
    </EmptyState>
  )
