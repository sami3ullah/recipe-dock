import type { TotalTimeRange } from "@recipe-dock/domain/recipe-total-time"
import { Button } from "@recipe-dock/ui/components/button"
import { useInfiniteQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useState } from "react"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"
import { RecipeSearchToolbar, SearchResultsView } from "../../components/recipe-search.tsx"
import { favoritesQuery } from "../../lib/api.ts"
import { useOnline } from "../../lib/online.ts"
import { timeText, yieldText } from "../../lib/recipe-text.ts"

/** Favorites: Recipes the Member marked, most recently favorited first. Private to them. */
const Favorites = () => {
  const online = useOnline()
  const [query, setQuery] = useState("")
  const [totalTime, setTotalTime] = useState<TotalTimeRange | null>(null)
  const { data, isPending, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useInfiniteQuery(favoritesQuery(totalTime))
  const recipes = data?.pages.flatMap((page) => page.recipes)
  return (
    <>
      <RecipeSearchToolbar
        title={<PageTitle>Favorites</PageTitle>}
        query={query}
        onQueryChange={setQuery}
        totalTime={totalTime}
        onTotalTimeChange={setTotalTime}
      />
      {query !== "" ? (
        <SearchResultsView query={query} totalTime={totalTime} onClear={() => setQuery("")} />
      ) : (
        <>
          {isPending && online ? (
            <p className="text-muted-foreground">Opening your favorites...</p>
          ) : null}
          {isPending && !online ? (
            <EmptyState technique="wait" title="You're offline.">
              Open Favorites with a connection and it will stay ready offline.
            </EmptyState>
          ) : null}
          {isError ? (
            <EmptyState technique="wait" title="Your favorites didn't load.">
              Please try again in a moment.
            </EmptyState>
          ) : null}
          {recipes?.length === 0 && !hasNextPage ? (
            totalTime === null ? (
              <EmptyState technique="plate" title="No favorites yet.">
                Tap the heart on a recipe you want to find again. Only you see your favorites.
              </EmptyState>
            ) : (
              <EmptyState technique="plate" title="No favorites in this time.">
                Tap the selected chip again to see all of your favorites.
              </EmptyState>
            )
          ) : null}
          {recipes === undefined || recipes.length === 0 ? null : (
            <ul aria-label="Favorites" className="flex flex-col gap-2">
              {recipes.map((recipe) => (
                <li key={recipe.id} className="flex flex-col">
                  <Link
                    to="/recipes/$recipeId"
                    params={{ recipeId: recipe.id }}
                    className="flex flex-col gap-1 rounded-2xl border bg-card px-4 py-3.5 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span className="font-serif text-xl">{recipe.title}</span>
                    <span className="text-sm text-muted-foreground">
                      {[yieldText(recipe.yield), timeText(recipe.totalTime)]
                        .filter((text) => text !== "")
                        .join(" · ")}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {hasNextPage ? (
            <Button
              variant="outline"
              size="lg"
              className="h-10 self-center px-5"
              onClick={() => (isFetchingNextPage ? undefined : void fetchNextPage())}
            >
              Show more
            </Button>
          ) : null}
        </>
      )}
    </>
  )
}

export const Route = createFileRoute("/_app/favorites")({
  head: () => ({ meta: [{ title: "Favorites - Recipe Dock" }] }),
  component: Favorites,
})
