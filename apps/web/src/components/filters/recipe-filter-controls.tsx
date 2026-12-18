import { EMPTY_AVAILABLE_OPTIONS } from "@recipe-dock/domain/recipe-filters"

import type { FilteredRecipesResponse } from "../../lib/api.ts"
import { useDesktop } from "../../lib/use-desktop.ts"
import { FilterDrawer } from "./filter-drawer.tsx"
import { QuickFilterBar } from "./quick-filter-bar.tsx"
import { SearchFilterBar } from "./search-filter-bar.tsx"
import type { RecipeFiltersController } from "./use-recipe-filters.ts"

/** Consistent Search + Filters button + Quick Filter rail + Calm Drawer for any recipe list. */
export function RecipeFilterControls({
  controller,
  data,
  searchPlaceholder,
  searchAriaLabel,
}: {
  readonly controller: RecipeFiltersController
  readonly data: FilteredRecipesResponse | undefined
  readonly searchPlaceholder?: string
  readonly searchAriaLabel?: string
}) {
  const isDesktop = useDesktop()

  return (
    <>
      <SearchFilterBar
        search={controller.filters.search}
        onSearchChange={controller.handleSearchChange}
        activeCount={controller.activeCount}
        filtersOpen={controller.drawerOpen}
        onToggleFilters={controller.handleToggleDrawer}
        placeholder={searchPlaceholder}
        ariaLabel={searchAriaLabel}
      />
      <QuickFilterBar
        filters={controller.filters}
        pinned={controller.quickFilters.pinned}
        unpinnedActive={controller.unpinnedActive}
        activeCount={controller.activeCount}
        onToggleFilter={controller.handleToggleFilter}
        onPinFilter={controller.quickFilters.togglePin}
        onClearAll={controller.handleClearAll}
      />
      <FilterDrawer
        open={controller.drawerOpen}
        isMobile={!isDesktop}
        mode={controller.drawerMode}
        onModeChange={controller.setDrawerMode}
        onClose={controller.handleCloseDrawer}
        filters={controller.filters}
        availableOptions={data?.availableOptions ?? EMPTY_AVAILABLE_OPTIONS}
        accessibleTags={data?.accessibleTags ?? []}
        totalMatches={data?.total ?? 0}
        pinned={controller.quickFilters.pinned}
        quickFilterError={controller.quickFilters.errorMessage}
        onToggleFilter={controller.handleToggleFilter}
        onClearAll={controller.handleClearAll}
        onTogglePin={controller.quickFilters.togglePin}
        onMovePinned={controller.quickFilters.movePinned}
        onResetDefaults={controller.quickFilters.resetDefaults}
      />
    </>
  )
}
