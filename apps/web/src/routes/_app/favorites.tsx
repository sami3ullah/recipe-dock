import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"
import { FilteredRecipeList } from "../../components/filters/filtered-recipe-list.tsx"
import { RecipeFilterControls } from "../../components/filters/recipe-filter-controls.tsx"
import { useRecipeFilters } from "../../components/filters/use-recipe-filters.ts"
import { filteredRecipesQuery } from "../../lib/api.ts"
import { useOnline } from "../../lib/online.ts"

/** Favorites: Recipes the Member marked, most recently favorited first. Private to them. */
const Favorites = () => {
  const online = useOnline()
  const controller = useRecipeFilters()
  const { data, isPending, isError } = useQuery(
    filteredRecipesQuery(controller.filters, controller.page, { kind: "favorites" }),
  )

  return (
    <>
      <div className="flex flex-col gap-3">
        <PageTitle>Favorites</PageTitle>
        <RecipeFilterControls controller={controller} data={data} />
      </div>

      {isPending && data === undefined && online ? (
        <p className="text-muted-foreground">Opening your favorites...</p>
      ) : null}
      {isPending && data === undefined && !online ? (
        <EmptyState technique="wait" title="You're offline.">
          Open Favorites with a connection and it will stay ready offline.
        </EmptyState>
      ) : null}
      {isError && data === undefined ? (
        <EmptyState technique="wait" title="Your favorites didn't load.">
          Please try again in a moment.
        </EmptyState>
      ) : null}

      {data !== undefined ? (
        <FilteredRecipeList
          recipes={data.items}
          page={data.page}
          totalPages={data.totalPages}
          hasActiveFilters={controller.hasAnyActive}
          onClearAll={controller.handleClearAll}
          onPageChange={controller.setPage}
          listLabel="Favorites"
          emptyTechnique="plate"
          emptyTitle="No favorites yet."
          emptyBody="Tap the heart on a recipe you want to find again. Only you see your favorites."
        />
      ) : null}
    </>
  )
}

export const Route = createFileRoute("/_app/favorites")({
  head: () => ({ meta: [{ title: "Favorites - Recipe Dock" }] }),
  component: Favorites,
})
