import { isNoAccess, isNotFound } from "../lib/api.ts"
import { useOnline } from "../lib/online.ts"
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

/** A Recipe that has never been opened on this device while online. */
export const RecipeNotAvailableOffline = () => (
  <EmptyState technique="wait" title="This Recipe isn't available offline yet">
    Open it once with a connection and it will stay ready offline.
  </EmptyState>
)

/** "Not available" or "no access" for a refused Recipe; offline message when offline; a gentle retry otherwise. */
export const RecipeNotLoaded = ({ error }: { readonly error: unknown }) => {
  const online = useOnline()
  if (isNoAccess(error)) return <NoAccessToRecipe />
  if (isNotFound(error)) return <RecipeNotAvailable />
  if (!online) return <RecipeNotAvailableOffline />
  if (error === null) return <RecipeNotAvailable />
  return (
    <EmptyState technique="wait" title="This Recipe didn't load">
      Please try again in a moment.
    </EmptyState>
  )
}
