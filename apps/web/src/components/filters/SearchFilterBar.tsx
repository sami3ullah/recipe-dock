import { IconClose } from "../Icons";
import { IconSearch, IconSliders } from "./FilterIcons";

interface SearchFilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  activeCount: number;
  filtersOpen: boolean;
  onToggleFilters: () => void;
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
        <span className="rf-search-icon">
          <IconSearch size={16} />
        </span>
        <input
          type="search"
          className="rf-search-input"
          placeholder="Search recipes, cuisines, ingredients, tags…"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label="Search recipes"
        />
        {search && (
          <button
            type="button"
            className="rf-search-clear db-pressable"
            aria-label="Clear search"
            onClick={() => onSearchChange("")}
          >
            <IconClose size={13} />
          </button>
        )}
      </div>

      <button
        type="button"
        className="rf-filter-btn db-pressable"
        data-open={filtersOpen ? "true" : undefined}
        data-has-active={activeCount > 0 ? "true" : undefined}
        aria-expanded={filtersOpen}
        onClick={onToggleFilters}
      >
        <IconSliders size={15} />
        <span>Filters</span>
        {activeCount > 0 && <span className="rf-badge">{activeCount}</span>}
      </button>
    </div>
  );
}
