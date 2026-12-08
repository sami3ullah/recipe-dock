import type { TotalTimeRange } from "@recipe-dock/domain/recipe-total-time"
import { Badge } from "@recipe-dock/ui/components/badge"
import { GlobeIcon, LockIcon, UsersIcon } from "@recipe-dock/ui/components/icons"
import { Button } from "@recipe-dock/ui/components/button"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useState } from "react"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"
import { ImportCards, useImportCards } from "../../components/import-cards.tsx"
import { InstallPromptCard } from "../../components/install-prompt.tsx"
import { RecentlyDeletedList } from "../../components/recently-deleted.tsx"
import { RecipeSearchToolbar, SearchResultsView } from "../../components/recipe-search.tsx"
import { CoverPhoto } from "../../components/recipe-view.tsx"
import { myRecipesQuery, recentlyDeletedQuery, type RecipeSummary } from "../../lib/api.ts"
import { useOnline } from "../../lib/online.ts"
import { timeText, yieldText } from "../../lib/recipe-text.ts"

const rowClass =
  "flex items-center gap-3 rounded-2xl border bg-card p-2.5 pr-4 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"

const RecipeRow = ({ recipe }: { readonly recipe: RecipeSummary }) => {
  const title = recipe.title.trim() === "" ? "Untitled recipe" : recipe.title
  const meta = [yieldText(recipe.yield), timeText(recipe.totalTime)].filter((t) => t !== "")
  const body = (
    <>
      <CoverPhoto
        recipeId={recipe.id}
        photoId={recipe.coverPhotoId}
        copy="small"
        className="size-16 shrink-0 rounded-xl"
      />
      <span className="flex min-w-0 flex-col gap-1">
        <span className="flex items-center gap-2">
          <span className="font-serif text-xl">{title}</span>
          {recipe.state === "draft" ? <Badge variant="secondary">Draft</Badge> : null}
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
      </span>
    </>
  )
  // A Draft opens where the Member left off writing; a Published Recipe opens to read.
  return recipe.state === "draft" ? (
    <Link
      to="/recipes/$recipeId/edit"
      params={{ recipeId: recipe.id }}
      search={{ screen: "review" }}
      className={rowClass}
    >
      {body}
    </Link>
  ) : (
    <Link to="/recipes/$recipeId" params={{ recipeId: recipe.id }} className={rowClass}>
      {body}
    </Link>
  )
}

/**
 * Recently deleted, folded at the foot of My Recipes on phone. Desktop has
 * its own page instead, from the sidebar.
 */
const RecentlyDeletedFoot = () => {
  const { data } = useQuery(recentlyDeletedQuery)
  if (data === undefined || data.recipes.length === 0) return null
  return (
    <details className="group flex flex-col gap-3 pt-4 md:hidden">
      <summary className="cursor-pointer list-none py-2 font-medium text-muted-foreground marker:hidden">
        Recently deleted ({data.recipes.length})
      </summary>
      <div className="flex flex-col gap-2 pt-2">
        <RecentlyDeletedList />
      </div>
    </details>
  )
}

/** My Recipes: the Member's own Recipes, Drafts badged, most recently edited first. */
const MyRecipes = () => {
  const online = useOnline()
  const [query, setQuery] = useState("")
  const [totalTime, setTotalTime] = useState<TotalTimeRange | null>(null)
  const { data, isPending, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useInfiniteQuery(myRecipesQuery(totalTime))
  const importCards = useImportCards()
  const recipes = data?.pages.flatMap((page) => page.recipes)
  return (
    <>
      <RecipeSearchToolbar
        title={<PageTitle>My Recipes</PageTitle>}
        query={query}
        onQueryChange={setQuery}
        totalTime={totalTime}
        onTotalTimeChange={setTotalTime}
      />
      {query !== "" ? (
        <SearchResultsView query={query} totalTime={totalTime} onClear={() => setQuery("")} />
      ) : (
        <>
          <InstallPromptCard />
          <ImportCards items={importCards} />
          {isPending && online ? (
            <p className="text-muted-foreground">Opening your notebook...</p>
          ) : null}
          {isPending && !online ? (
            <EmptyState technique="wait" title="You're offline.">
              Open My Recipes with a connection and it will stay ready offline.
            </EmptyState>
          ) : null}
          {isError ? (
            <EmptyState technique="wait" title="Your recipes didn't load.">
              Please try again in a moment.
            </EmptyState>
          ) : null}
          {recipes?.length === 0 ? (
            totalTime === null ? (
              importCards.length === 0 ? (
                <EmptyState technique="pan" title="Your notebook is empty.">
                  Start with a dish someone taught you.
                </EmptyState>
              ) : null
            ) : (
              <EmptyState technique="pan" title="No recipes in this time.">
                Tap the selected chip again to see all of your recipes.
              </EmptyState>
            )
          ) : null}
          {recipes === undefined || recipes.length === 0 ? null : (
            <ul aria-label="My Recipes" className="flex flex-col gap-2">
              {recipes.map((recipe) => (
                <li key={recipe.id} className="flex flex-col">
                  <RecipeRow recipe={recipe} />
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
          <RecentlyDeletedFoot />
        </>
      )}
    </>
  )
}

export const Route = createFileRoute("/_app/recipes")({
  head: () => ({ meta: [{ title: "My Recipes - Recipe Dock" }] }),
  component: MyRecipes,
})
