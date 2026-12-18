import { EMPTY_AVAILABLE_OPTIONS } from "@recipe-dock/domain/recipe-filters"
import type { ReactNode } from "react"

import type { FilteredRecipesResponse } from "../../lib/api.ts"
import { useDesktop } from "../../lib/use-desktop.ts"
import { FilterDrawer } from "./filter-drawer.tsx"
import { QuickFilterBar } from "./quick-filter-bar.tsx"
import { SearchFilterBar } from "./search-filter-bar.tsx"
import type { RecipeFiltersController } from "./use-recipe-filters.ts"

/**
 * Editorial filter header: pairs the page/section heading inline with the pill
 * Search + Filters controls on tablet/desktop, followed by a hairline divider
 * and the Quick Filter rail + Calm Drawer.
 */
export function RecipeFilterControls({
  heading,
  controller,
  data,
  searchPlaceholder,
  searchAriaLabel,
}: {
  readonly heading?: ReactNode
  readonly controller: RecipeFiltersController
  readonly data: FilteredRecipesResponse | undefined
  readonly searchPlaceholder?: string
  readonly searchAriaLabel?: string
}) {
  const isDesktop = useDesktop()

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between md:gap-6">
        {heading ? <div className="shrink-0">{heading}</div> : null}
        <SearchFilterBar
          search={controller.filters.search}
          onSearchChange={controller.handleSearchChange}
          activeCount={controller.activeCount}
          filtersOpen={controller.drawerOpen}
          onToggleFilters={controller.handleToggleDrawer}
          placeholder={searchPlaceholder}
          ariaLabel={searchAriaLabel}
          className={heading ? "w-full md:max-w-md md:flex-1" : "w-full"}
        />
      </div>

      <div className="border-t border-border/80 pt-3">
        <QuickFilterBar
          filters={controller.filters}
          pinned={controller.quickFilters.pinned}
          unpinnedActive={controller.unpinnedActive}
          activeCount={controller.activeCount}
          onToggleFilter={controller.handleToggleFilter}
          onPinFilter={controller.quickFilters.togglePin}
          onClearAll={controller.handleClearAll}
        />
      </div>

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
    </div>
  )
}
