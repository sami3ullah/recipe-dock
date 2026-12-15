import {
  countActiveFilters,
  EMPTY_AVAILABLE_OPTIONS,
  EMPTY_FILTERS,
  getActiveFilterChips,
  toggleFilter,
  type FacetGroup,
} from "@recipe-dock/domain/recipe-filters"
import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { useCallback, useMemo, useState } from "react"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"
import { FilterDrawer } from "../../components/filters/filter-drawer.tsx"
import { FilteredRecipeList } from "../../components/filters/filtered-recipe-list.tsx"
import { QuickFilterBar } from "../../components/filters/quick-filter-bar.tsx"
import { SearchFilterBar } from "../../components/filters/search-filter-bar.tsx"
import { ImportCards, useImportCards } from "../../components/import-cards.tsx"
import { InstallPromptCard } from "../../components/install-prompt.tsx"
import { RecentlyDeletedList } from "../../components/recently-deleted.tsx"
import { useQuickFilters } from "../../hooks/use-quick-filters.ts"
import { useUrlFilters } from "../../hooks/use-url-filters.ts"
import { filteredRecipesQuery, recentlyDeletedQuery } from "../../lib/api.ts"
import { useOnline } from "../../lib/online.ts"
import { useDesktop } from "../../lib/use-desktop.ts"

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
  const isDesktop = useDesktop()
  const { filters, page, setFilters, setPage } = useUrlFilters()
  const quickFilters = useQuickFilters()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [drawerMode, setDrawerMode] = useState<"filter" | "customize">("filter")

  const { data, isPending, isError } = useQuery(filteredRecipesQuery(filters, page))
  const importCards = useImportCards()

  const activeCount = useMemo(() => countActiveFilters(filters), [filters])
  const hasAnyActive = activeCount > 0 || filters.search.trim().length > 0

  const unpinnedActive = useMemo(() => {
    const pinnedSet = new Set(quickFilters.pinned.map((c) => c.id))
    return getActiveFilterChips(filters).filter((chip) => !pinnedSet.has(chip.id))
  }, [filters, quickFilters.pinned])

  const handleToggleFilter = useCallback(
    (group: FacetGroup, value: string) => {
      setFilters((prev) => toggleFilter(prev, group, value))
    },
    [setFilters],
  )

  const handleSearchChange = useCallback(
    (value: string) => {
      setFilters((prev) => ({ ...prev, search: value }), { replace: true })
    },
    [setFilters],
  )

  const handleClearAll = useCallback(() => {
    setFilters(EMPTY_FILTERS)
  }, [setFilters])

  const handleToggleDrawer = useCallback(() => {
    if (!drawerOpen) {
      setDrawerMode("filter")
      setDrawerOpen(true)
    } else {
      setDrawerOpen(false)
    }
  }, [drawerOpen])

  const handleCloseDrawer = useCallback(() => {
    setDrawerOpen(false)
  }, [])

  return (
    <>
      <div className="flex flex-col gap-3">
        <PageTitle>My Recipes</PageTitle>
        <SearchFilterBar
          search={filters.search}
          onSearchChange={handleSearchChange}
          activeCount={activeCount}
          filtersOpen={drawerOpen}
          onToggleFilters={handleToggleDrawer}
        />
        <QuickFilterBar
          filters={filters}
          pinned={quickFilters.pinned}
          unpinnedActive={unpinnedActive}
          activeCount={activeCount}
          onToggleFilter={handleToggleFilter}
          onPinFilter={quickFilters.togglePin}
          onClearAll={handleClearAll}
        />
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
          hasActiveFilters={hasAnyActive}
          hasImportCards={importCards.length > 0}
          onClearAll={handleClearAll}
          onPageChange={setPage}
        />
      ) : null}

      <RecentlyDeletedFoot />

      <FilterDrawer
        open={drawerOpen}
        isMobile={!isDesktop}
        mode={drawerMode}
        onModeChange={setDrawerMode}
        onClose={handleCloseDrawer}
        filters={filters}
        availableOptions={data?.availableOptions ?? EMPTY_AVAILABLE_OPTIONS}
        accessibleTags={data?.accessibleTags ?? []}
        totalMatches={data?.total ?? 0}
        pinned={quickFilters.pinned}
        quickFilterError={quickFilters.errorMessage}
        onToggleFilter={handleToggleFilter}
        onClearAll={handleClearAll}
        onTogglePin={quickFilters.togglePin}
        onMovePinned={quickFilters.movePinned}
        onResetDefaults={quickFilters.resetDefaults}
      />
    </>
  )
}

export const Route = createFileRoute("/_app/recipes")({
  head: () => ({ meta: [{ title: "My Recipes - Recipe Dock" }] }),
  component: MyRecipes,
})
