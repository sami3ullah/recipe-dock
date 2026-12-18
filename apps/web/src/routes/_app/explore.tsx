import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"
import { EditorialRecipeCard } from "../../components/filters/editorial-recipe-card.tsx"
import { FilteredRecipeList } from "../../components/filters/filtered-recipe-list.tsx"
import { RecipeFilterControls } from "../../components/filters/recipe-filter-controls.tsx"
import { useRecipeFilters } from "../../components/filters/use-recipe-filters.ts"
import { filteredRecipesQuery } from "../../lib/api.ts"
import { useOnline } from "../../lib/online.ts"

/** Public Feed: Published Public Recipes, ordered by when each first became Public, newest first. */
const Explore = () => {
  const online = useOnline()
  const controller = useRecipeFilters()
  const { data, isPending, isError } = useQuery(
    filteredRecipesQuery(controller.filters, controller.page, { kind: "public" }),
  )

  return (
    <>
      <RecipeFilterControls
        heading={<PageTitle>Public Feed</PageTitle>}
        controller={controller}
        data={data}
      />

      {isPending && data === undefined && online ? (
        <p className="text-muted-foreground">Opening the Public Feed...</p>
      ) : null}
      {isPending && data === undefined && !online ? (
        <EmptyState technique="wait" title="You're offline.">
          Open the Public Feed with a connection and it will stay ready offline.
        </EmptyState>
      ) : null}
      {isError && data === undefined ? (
        <EmptyState technique="wait" title="The Public Feed didn't load.">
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
          listLabel="Public Feed"
          emptyTechnique="sprinkle"
          emptyTitle="Nothing public yet."
          emptyBody="Recipes members share with everyone will show up here, newest first."
          renderRow={(recipe) => (
            <EditorialRecipeCard recipe={recipe} showAuthor showAuthorCountry />
          )}
        />
      ) : null}
    </>
  )
}

export const Route = createFileRoute("/_app/explore")({
  head: () => ({ meta: [{ title: "Public Feed - Recipe Dock" }] }),
  component: Explore,
})
