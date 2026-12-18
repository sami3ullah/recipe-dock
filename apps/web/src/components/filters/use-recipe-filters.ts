import {
  countActiveFilters,
  EMPTY_FILTERS,
  getActiveFilterChips,
  toggleFilter,
  type FacetGroup,
} from "@recipe-dock/domain/recipe-filters"
import { useCallback, useMemo, useState } from "react"

import { useQuickFilters } from "../../hooks/use-quick-filters.ts"
import { useUrlFilters } from "../../hooks/use-url-filters.ts"

/**
 * Shared filter state for every recipe list view (My Recipes, Favorites,
 * Public Feed, Group Pages, and Member Profiles). Syncs active filters to the
 * URL and shares the Member's pinned Quick Filters across views.
 */
export function useRecipeFilters() {
  const { filters, page, setFilters, setPage } = useUrlFilters()
  const quickFilters = useQuickFilters()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [drawerMode, setDrawerMode] = useState<"filter" | "customize">("filter")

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

  return {
    filters,
    page,
    setPage,
    quickFilters,
    drawerOpen,
    drawerMode,
    setDrawerMode,
    activeCount,
    hasAnyActive,
    unpinnedActive,
    handleToggleFilter,
    handleSearchChange,
    handleClearAll,
    handleToggleDrawer,
    handleCloseDrawer,
  }
}

export type RecipeFiltersController = ReturnType<typeof useRecipeFilters>
