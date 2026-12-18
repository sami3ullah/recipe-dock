import { Trash2Icon } from "@recipe-dock/ui/components/icons"
import { useQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"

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
 * Recently deleted at the foot of My Recipes: inline collapsible disclosure on
 * phone, and a clean link to `/recently-deleted` on tablet/desktop.
 */
const RecentlyDeletedFoot = () => {
  const { data } = useQuery(recentlyDeletedQuery)
  if (data === undefined || data.recipes.length === 0) return null
  const count = data.recipes.length
  return (
    <>
      <details className="group flex flex-col gap-3 border-t border-border/70 pt-4 md:hidden">
        <summary className="cursor-pointer list-none py-2 font-medium text-muted-foreground marker:hidden">
          Recently deleted ({count})
        </summary>
        <div className="flex flex-col gap-2 pt-2">
          <RecentlyDeletedList />
        </div>
      </details>

      <div className="hidden items-center justify-between border-t border-border/70 pt-4 md:flex">
        <Link
          to="/recently-deleted"
          className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Trash2Icon className="size-4" aria-hidden="true" />
          Recently deleted
          <span className="rounded-full bg-sunken px-2 py-0.5 text-xs tabular-nums">{count}</span>
        </Link>
      </div>
    </>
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
      <RecipeFilterControls
        heading={<PageTitle>My Recipes</PageTitle>}
        controller={controller}
        data={data}
      />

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
          showSharedBy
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
