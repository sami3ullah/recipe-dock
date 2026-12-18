import type { Technique } from "@recipe-dock/domain/technique"
import { Button } from "@recipe-dock/ui/components/button"
import type { ReactNode } from "react"

import type { FilteredRecipeSummary } from "../../lib/api.ts"
import { EmptyState } from "../empty-state.tsx"
import { EditorialRecipeCard } from "./editorial-recipe-card.tsx"

export function FilteredRecipeList({
  recipes,
  page,
  totalPages,
  hasActiveFilters,
  hasImportCards = false,
  onClearAll,
  onPageChange,
  listLabel = "My Recipes",
  listClassName = "grid grid-cols-1 gap-x-6 gap-y-8 md:grid-cols-2 lg:grid-cols-3",
  emptyTechnique = "pan",
  emptyTitle = "Your notebook is empty.",
  emptyBody = "Start with a dish someone taught you.",
  showSharedBy = false,
  renderRow,
}: {
  readonly recipes: ReadonlyArray<FilteredRecipeSummary>
  readonly page: number
  readonly totalPages: number
  readonly hasActiveFilters: boolean
  readonly hasImportCards?: boolean
  readonly onClearAll: () => void
  readonly onPageChange: (nextPage: number) => void
  readonly listLabel?: string
  readonly listClassName?: string
  readonly emptyTechnique?: Technique
  readonly emptyTitle?: string
  readonly emptyBody?: ReactNode
  readonly showSharedBy?: boolean
  readonly renderRow?: (recipe: FilteredRecipeSummary) => ReactNode
}) {
  if (recipes.length === 0) {
    if (hasActiveFilters) {
      return (
        <EmptyState technique={emptyTechnique} title="No recipes match these filters.">
          <span className="flex flex-col items-center gap-3">
            <span>Try clearing a filter or broadening your search.</span>
            <Button type="button" variant="outline" size="sm" onClick={onClearAll}>
              Clear all filters
            </Button>
          </span>
        </EmptyState>
      )
    }
    if (hasImportCards) return null
    return (
      <EmptyState technique={emptyTechnique} title={emptyTitle}>
        {emptyBody}
      </EmptyState>
    )
  }

  return (
    <>
      <ul aria-label={listLabel} className={listClassName}>
        {recipes.map((recipe) => (
          <li key={recipe.id} className="min-w-0">
            {renderRow ? (
              renderRow(recipe)
            ) : (
              <EditorialRecipeCard recipe={recipe} showVisibility showSharedBy={showSharedBy} />
            )}
          </li>
        ))}
      </ul>

      {totalPages > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-center gap-3 pt-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            Previous
          </Button>
          <span className="text-sm text-muted-foreground tabular-nums">
            Page {page} of {totalPages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
          >
            Next
          </Button>
        </nav>
      ) : null}
    </>
  )
}
