import { SearchIcon, SlidersHorizontalIcon, XIcon } from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"

interface SearchFilterBarProps {
  readonly search: string
  readonly onSearchChange: (value: string) => void
  readonly activeCount: number
  readonly filtersOpen: boolean
  readonly onToggleFilters: () => void
  readonly placeholder?: string | undefined
  readonly ariaLabel?: string | undefined
  readonly className?: string | undefined
}

export function SearchFilterBar({
  search,
  onSearchChange,
  activeCount,
  filtersOpen,
  onToggleFilters,
  placeholder = "Search recipes, cuisines, ingredients, tags…",
  ariaLabel = "Search recipes",
  className,
}: SearchFilterBarProps) {
  return (
    <div className={cn("rf-search-row", className)}>
      <div className="rf-search-field">
        <span className="rf-search-icon" aria-hidden="true">
          <SearchIcon className="size-4" />
        </span>
        <input
          type="search"
          enterKeyHint="search"
          className="rf-search-input"
          placeholder={placeholder}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label={ariaLabel}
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
