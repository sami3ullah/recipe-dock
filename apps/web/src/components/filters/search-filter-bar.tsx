import { SearchIcon, SlidersHorizontalIcon, XIcon } from "@recipe-dock/ui/components/icons"

interface SearchFilterBarProps {
  readonly search: string
  readonly onSearchChange: (value: string) => void
  readonly activeCount: number
  readonly filtersOpen: boolean
  readonly onToggleFilters: () => void
}

export function SearchFilterBar({
  search,
  onSearchChange,
  activeCount,
  filtersOpen,
  onToggleFilters,
}: SearchFilterBarProps) {
  return (
    <div className="rf-search-row">
      <div className="rf-search-field">
        <span className="rf-search-icon" aria-hidden="true">
          <SearchIcon className="size-4" />
        </span>
        <input
          type="search"
          className="rf-search-input"
          placeholder="Search recipes, cuisines, ingredients, tags…"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label="Search recipes"
        />
        {search ? (
          <button
            type="button"
            className="rf-search-clear"
            aria-label="Clear search"
            onClick={() => onSearchChange("")}
          >
            <XIcon className="size-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <button
        type="button"
        className="rf-filter-btn"
        data-open={filtersOpen ? "true" : undefined}
        data-has-active={activeCount > 0 ? "true" : undefined}
        aria-expanded={filtersOpen}
        onClick={onToggleFilters}
      >
        <SlidersHorizontalIcon className="size-4" aria-hidden="true" />
        <span>Filters</span>
        {activeCount > 0 ? <span className="rf-badge">{activeCount}</span> : null}
      </button>
    </div>
  )
}
