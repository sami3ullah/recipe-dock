import { formatTotalTime, type RecipeSummary } from "@dish-book/shared";
import { RecipeCategoryIcon } from "../Icons";
import { IconClock } from "./FilterIcons";

interface RecipeFeedProps {
  recipes: RecipeSummary[];
  total: number;
  totalAccessible: number;
  page: number;
  totalPages: number;
  loading: boolean;
  error: string | null;
  hasActiveFilters: boolean;
  onClearAll: () => void;
  onPageChange: (page: number) => void;
}

export function RecipeFeed({
  recipes,
  total,
  totalAccessible,
  page,
  totalPages,
  loading,
  error,
  hasActiveFilters,
  onClearAll,
  onPageChange,
}: RecipeFeedProps) {
  if (error) {
    return (
      <div className="rf-empty" role="alert">
        <p className="rf-empty-title">Could not load recipes</p>
        <p className="rf-empty-sub">{error}</p>
      </div>
    );
  }

  if (!loading && recipes.length === 0) {
    return (
      <div className="rf-empty">
        <p className="rf-empty-title">
          {hasActiveFilters ? "No recipes match these filters" : "No recipes yet"}
        </p>
        <p className="rf-empty-sub">
          {hasActiveFilters
            ? "Try removing one of your active filters or widening your time threshold."
            : "Add or import your first recipe to get started."}
        </p>
        {hasActiveFilters && (
          <button type="button" className="rf-empty-btn db-pressable" onClick={onClearAll}>
            Clear all filters
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="rf-feed-wrap" data-loading={loading ? "true" : undefined}>
      <div className="rf-feed-meta">
        <span>
          Showing <strong>{total}</strong> of {totalAccessible}{" "}
          {totalAccessible === 1 ? "recipe" : "recipes"}
        </span>
      </div>
      <div className="rf-grid">
        {recipes.map((recipe) => (
          <article key={recipe.id} className="rf-card">
            <div className="recipe-card-icon">
              <RecipeCategoryIcon kind={recipe.icon} />
            </div>
            <div className="rf-card-body">
              <div className="rf-card-top">
                <h2 className="rf-card-title">{recipe.title}</h2>
                {recipe.status === "Importing" ? (
                  <span className="recipe-card-badge" data-importing="true">
                    <span className="importing-dot" />
                    Importing
                  </span>
                ) : recipe.status ? (
                  <span className="rf-card-status">{recipe.status}</span>
                ) : recipe.sharedBy ? (
                  <span className="rf-card-shared">Shared by {recipe.sharedBy}</span>
                ) : null}
              </div>
              <div className="rf-card-sub">
                <span className="rf-card-time">
                  <IconClock size={12} />
                  {formatTotalTime(recipe.totalMinutes)}
                </span>
                <span className="rf-dot" aria-hidden="true">
                  ·
                </span>
                <span>{recipe.servings}</span>
              </div>
              <div className="rf-card-facets">
                {recipe.cuisines.map((c) => (
                  <span key={`c-${c}`} className="rf-facet-tag rf-facet-tag--cuisine">
                    {c}
                  </span>
                ))}
                {recipe.mealTypes.map((m) => (
                  <span key={`m-${m}`} className="rf-facet-tag">
                    {m}
                  </span>
                ))}
                {recipe.foodCategories.slice(0, 1).map((f) => (
                  <span key={`f-${f}`} className="rf-facet-tag">
                    {f}
                  </span>
                ))}
                {recipe.tags.slice(0, 2).map((t) => (
                  <span key={`t-${t}`} className="rf-facet-tag rf-facet-tag--free">
                    #{t}
                  </span>
                ))}
              </div>
            </div>
          </article>
        ))}
      </div>

      {totalPages > 1 && (
        <nav className="rf-pagination" aria-label="Recipe pages">
          <button
            type="button"
            className="rf-btn-secondary db-pressable"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            Previous
          </button>
          <span className="rf-pagination-info">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className="rf-btn-secondary db-pressable"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
          >
            Next
          </button>
        </nav>
      )}
    </div>
  );
}
