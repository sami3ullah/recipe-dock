import type { Technique } from "@recipe-dock/domain/technique"
import { Badge } from "@recipe-dock/ui/components/badge"
import { Button } from "@recipe-dock/ui/components/button"
import { GlobeIcon, LockIcon, UsersIcon } from "@recipe-dock/ui/components/icons"
import { Link } from "@tanstack/react-router"
import type { ReactNode } from "react"

import type { FilteredRecipeSummary } from "../../lib/api.ts"
import { timeText, yieldText } from "../../lib/recipe-text.ts"
import { EmptyState } from "../empty-state.tsx"
import { CoverPhoto } from "../recipe-view.tsx"

const rowClass =
  "flex items-center gap-3 rounded-2xl border bg-card p-2.5 pr-4 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"

export function formatMinutesLabel(recipe: FilteredRecipeSummary): string {
  if (recipe.totalTime !== null) return timeText(recipe.totalTime)
  if (recipe.totalMinutes === null) return ""
  if (recipe.totalMinutes < 60) return `${recipe.totalMinutes} min`
  const hrs = Math.floor(recipe.totalMinutes / 60)
  const mins = recipe.totalMinutes % 60
  return mins === 0 ? `${hrs} hr` : `${hrs} hr ${mins} min`
}

export function RecipeFacetPills({ recipe }: { readonly recipe: FilteredRecipeSummary }) {
  const facets = [...recipe.cuisines, ...recipe.mealTypes, ...recipe.foodCategories]
  if (facets.length === 0 && recipe.tags.length === 0) return null
  return (
    <span className="flex flex-wrap gap-1 pt-0.5">
      {facets.slice(0, 4).map((facet) => (
        <span
          key={facet}
          className="rounded-full border bg-sunken px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
        >
          {facet}
        </span>
      ))}
      {recipe.tags.slice(0, 3).map((tag) => (
        <span
          key={tag}
          className="rounded-full border border-dashed px-2 py-0.5 text-[11px] text-muted-foreground"
        >
          {tag}
        </span>
      ))}
    </span>
  )
}

function RecipeRow({ recipe }: { readonly recipe: FilteredRecipeSummary }) {
  const title = recipe.title.trim() === "" ? "Untitled recipe" : recipe.title
  const meta = [yieldText(recipe.yield), formatMinutesLabel(recipe)].filter((t) => t !== "")
  const body = (
    <>
      <CoverPhoto
        recipeId={recipe.id}
        photoId={recipe.coverPhotoId}
        copy="small"
        className="size-16 shrink-0 rounded-xl"
      />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-center gap-2">
          <span className="truncate font-serif text-xl">{title}</span>
          {recipe.state === "draft" ? <Badge variant="secondary">Draft</Badge> : null}
          {recipe.sharedBy ? (
            <span className="shrink-0 text-xs font-medium text-brand-text">
              Shared by {recipe.sharedBy}
            </span>
          ) : null}
        </span>
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          {recipe.state === "published" ? (
            recipe.visibility === "public" ? (
              <GlobeIcon className="size-3.5" aria-label="Public" />
            ) : recipe.visibility === "group" ? (
              <UsersIcon className="size-3.5" aria-label="Groups" />
            ) : (
              <LockIcon className="size-3.5" aria-label="Private" />
            )
          ) : null}
          {meta.join(" · ")}
        </span>
        <RecipeFacetPills recipe={recipe} />
      </span>
    </>
  )

  return recipe.state === "draft" ? (
    <Link to="/recipes/$recipeId/edit" params={{ recipeId: recipe.id }} className={rowClass}>
      {body}
    </Link>
  ) : (
    <Link to="/recipes/$recipeId" params={{ recipeId: recipe.id }} className={rowClass}>
      {body}
    </Link>
  )
}

export function FilteredRecipeList({
  recipes,
  page,
  totalPages,
  hasActiveFilters,
  hasImportCards = false,
  onClearAll,
  onPageChange,
  listLabel = "My Recipes",
  listClassName = "flex flex-col gap-2",
  emptyTechnique = "pan",
  emptyTitle = "Your notebook is empty.",
  emptyBody = "Start with a dish someone taught you.",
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
          <li key={recipe.id} className="flex flex-col">
            {renderRow ? renderRow(recipe) : <RecipeRow recipe={recipe} />}
          </li>
        ))}
      </ul>

      {totalPages > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-center gap-3 pt-2">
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
