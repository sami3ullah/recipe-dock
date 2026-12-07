import { createFileRoute } from "@tanstack/react-router"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"

const Favorites = () => (
  <>
    <PageTitle>Favorites</PageTitle>
    <EmptyState technique="plate" title="No favorites yet.">
      Tap the heart on a recipe you want to find again. Only you see your favorites.
    </EmptyState>
  </>
)

export const Route = createFileRoute("/_app/favorites")({
  head: () => ({ meta: [{ title: "Favorites - Recipe Dock" }] }),
  component: Favorites,
})
