import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"
import { FilteredRecipeList } from "../../components/filters/filtered-recipe-list.tsx"
import { RecipeFilterControls } from "../../components/filters/recipe-filter-controls.tsx"
import { useRecipeFilters } from "../../components/filters/use-recipe-filters.ts"
import { ImportCards, useImportCards } from "../../components/import-cards.tsx"
import { InstallPromptCard } from "../../components/install-prompt.tsx"
import { RecentlyDeletedList } from "../../components/recently-deleted.tsx"
import { filteredRecipesQuery, recentlyDeletedQuery } from "../../lib/api.ts"
import { useOnline } from "../../lib/online.ts"

/**
 * Recently deleted, folded at the foot of My Recipes on phone. Desktop has
 * its own page instead, from the sidebar.
 */
const RecentlyDeletedFoot = () => {
  const { data } = useQuery(recentlyDeletedQuery)
  if (data === undefined || data.recipes.length === 0) return null
  return (
    <details className="group flex flex-col gap-3 pt-4 md:hidden">
      <summary className="cursor-pointer list-none py-2 font-medium text-muted-foreground marker:hidden">
        Recently deleted ({data.recipes.length})
      </summary>
      <div className="flex flex-col gap-2 pt-2">
        <RecentlyDeletedList />
      </div>
    </details>
  )
}

/** My Recipes: structured filters, Calm Drawer, customizable Quick Filter bar, and accessible recipes. */
const MyRecipes = () => {
  const online = useOnline()
  const controller = useRecipeFilters()
  const { data, isPending, isError } = useQuery(
    filteredRecipesQuery(controller.filters, controller.page, { kind: "accessible" }),
  )
  const importCards = useImportCards()

  return (
    <>
      <div className="flex flex-col gap-3">
        <PageTitle>My Recipes</PageTitle>
        <RecipeFilterControls controller={controller} data={data} />
      </div>

      <InstallPromptCard />
      <ImportCards items={importCards} />

      {isPending && data === undefined && online ? (
        <p className="text-muted-foreground">Opening your notebook...</p>
      ) : null}
      {isPending && data === undefined && !online ? (
        <EmptyState technique="wait" title="You're offline.">
          Open My Recipes with a connection and it will stay ready offline.
        </EmptyState>
      ) : null}
      {isError && data === undefined ? (
        <EmptyState technique="wait" title="Your recipes didn't load.">
          Please try again in a moment.
        </EmptyState>
      ) : null}

      {data !== undefined ? (
        <FilteredRecipeList
          recipes={data.items}
          page={data.page}
          totalPages={data.totalPages}
          hasActiveFilters={controller.hasAnyActive}
          hasImportCards={importCards.length > 0}
          onClearAll={controller.handleClearAll}
          onPageChange={controller.setPage}
        />
      ) : null}

      <RecentlyDeletedFoot />
    </>
  )
}

export const Route = createFileRoute("/_app/recipes")({
  head: () => ({ meta: [{ title: "My Recipes - Recipe Dock" }] }),
  component: MyRecipes,
})
