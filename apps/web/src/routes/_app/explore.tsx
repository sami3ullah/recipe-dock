import { useQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"
import {
  FilteredRecipeList,
  formatMinutesLabel,
  RecipeFacetPills,
} from "../../components/filters/filtered-recipe-list.tsx"
import { RecipeFilterControls } from "../../components/filters/recipe-filter-controls.tsx"
import { useRecipeFilters } from "../../components/filters/use-recipe-filters.ts"
import { MemberLink } from "../../components/member-link.tsx"
import { CoverPhoto } from "../../components/recipe-view.tsx"
import { type FilteredRecipeSummary, filteredRecipesQuery } from "../../lib/api.ts"
import { countryName } from "../../lib/countries.ts"
import { useOnline } from "../../lib/online.ts"
import { yieldText } from "../../lib/recipe-text.ts"

const FeedRow = ({ recipe }: { readonly recipe: FilteredRecipeSummary }) => {
  const meta = [yieldText(recipe.yield), formatMinutesLabel(recipe)].filter((t) => t !== "")
  return (
    <article className="flex items-start gap-3 rounded-2xl border bg-card p-3 pr-4">
      <Link to="/recipes/$recipeId" params={{ recipeId: recipe.id }} className="shrink-0">
        <CoverPhoto
          recipeId={recipe.id}
          photoId={recipe.coverPhotoId}
          copy="small"
          className="size-16 rounded-xl"
        />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Link
          to="/recipes/$recipeId"
          params={{ recipeId: recipe.id }}
          className="font-serif text-xl underline-offset-4 hover:underline"
        >
          {recipe.title}
        </Link>
        {recipe.description === "" ? null : (
          <p className="line-clamp-2 text-sm text-muted-foreground">{recipe.description}</p>
        )}
        <p className="text-sm text-muted-foreground">
          by <MemberLink memberId={recipe.ownerId}>{recipe.authorName}</MemberLink>
          {recipe.authorCountry === null ? null : ` · ${countryName(recipe.authorCountry)}`}
          {meta.length === 0 ? null : ` · ${meta.join(" · ")}`}
        </p>
        <RecipeFacetPills recipe={recipe} />
      </div>
    </article>
  )
}

/** Public Feed: Published Public Recipes, ordered by when each first became Public, newest first. */
const Explore = () => {
  const online = useOnline()
  const controller = useRecipeFilters()
  const { data, isPending, isError } = useQuery(
    filteredRecipesQuery(controller.filters, controller.page, { kind: "public" }),
  )

  return (
    <>
      <div className="flex flex-col gap-3">
        <PageTitle>Public Feed</PageTitle>
        <RecipeFilterControls controller={controller} data={data} />
      </div>

      {isPending && data === undefined && online ? (
        <p className="text-muted-foreground">Opening the Public Feed...</p>
      ) : null}
      {isPending && data === undefined && !online ? (
        <EmptyState technique="wait" title="You're offline.">
          Open the Public Feed with a connection and it will stay ready offline.
        </EmptyState>
      ) : null}
      {isError && data === undefined ? (
        <EmptyState technique="wait" title="The Public Feed didn't load.">
          Please try again in a moment.
        </EmptyState>
      ) : null}

      {data !== undefined ? (
        <FilteredRecipeList
          recipes={data.items}
          page={data.page}
          totalPages={data.totalPages}
          hasActiveFilters={controller.hasAnyActive}
          onClearAll={controller.handleClearAll}
          onPageChange={controller.setPage}
          listLabel="Public Feed"
          listClassName="flex flex-col gap-2.5"
          emptyTechnique="sprinkle"
          emptyTitle="Nothing public yet."
          emptyBody="Recipes members share with everyone will show up here, newest first."
          renderRow={(recipe) => <FeedRow recipe={recipe} />}
        />
      ) : null}
    </>
  )
}

export const Route = createFileRoute("/_app/explore")({
  head: () => ({ meta: [{ title: "Public Feed - Recipe Dock" }] }),
  component: Explore,
})
