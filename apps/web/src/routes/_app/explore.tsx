import type { TotalTimeRange } from "@recipe-dock/domain/recipe-total-time"
import { Button } from "@recipe-dock/ui/components/button"
import { useInfiniteQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useState } from "react"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"
import { MemberLink } from "../../components/member-link.tsx"
import { RecipeSearchToolbar, SearchResultsView } from "../../components/recipe-search.tsx"
import { CoverPhoto, TagList } from "../../components/recipe-view.tsx"
import { type PublicFeedRecipe, publicFeedQuery } from "../../lib/api.ts"
import { countryName } from "../../lib/countries.ts"
import { useOnline } from "../../lib/online.ts"
import { timeText, yieldText } from "../../lib/recipe-text.ts"

const FeedRow = ({ entry }: { readonly entry: PublicFeedRecipe }) => {
  const { recipe, author } = entry
  const meta = [yieldText(recipe.yield), timeText(recipe.totalTime)].filter((t) => t !== "")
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
          by <MemberLink memberId={author.id}>{author.displayName}</MemberLink>
          {author.country === null ? null : ` · ${countryName(author.country)}`}
          {meta.length === 0 ? null : ` · ${meta.join(" · ")}`}
        </p>
        <TagList tags={recipe.tags} />
      </div>
    </article>
  )
}

/** Public Feed: Published Public Recipes, ordered by when each first became Public, newest first. */
const Explore = () => {
  const online = useOnline()
  const [query, setQuery] = useState("")
  const [totalTime, setTotalTime] = useState<TotalTimeRange | null>(null)
  const { data, isPending, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useInfiniteQuery(publicFeedQuery(totalTime))
  const recipes = data?.pages.flatMap((page) => page.recipes)

  return (
    <>
      <RecipeSearchToolbar
        title={<PageTitle>Public Feed</PageTitle>}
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
            <p className="text-muted-foreground">Opening the Public Feed...</p>
          ) : null}
          {isPending && !online ? (
            <EmptyState technique="wait" title="You're offline.">
              Open the Public Feed with a connection and it will stay ready offline.
            </EmptyState>
          ) : null}
          {isError ? (
            <EmptyState technique="wait" title="The Public Feed didn't load.">
              Please try again in a moment.
            </EmptyState>
          ) : null}
          {recipes?.length === 0 ? (
            totalTime === null ? (
              <EmptyState technique="sprinkle" title="Nothing public yet.">
                Recipes members share with everyone will show up here, newest first.
              </EmptyState>
            ) : (
              <EmptyState technique="sprinkle" title="No public recipes in this time.">
                Tap the selected chip again to see the full Public Feed.
              </EmptyState>
            )
          ) : null}
          {recipes === undefined || recipes.length === 0 ? null : (
            <ul aria-label="Public Feed" className="flex flex-col gap-2.5">
              {recipes.map((entry) => (
                <li key={entry.recipe.id}>
                  <FeedRow entry={entry} />
                </li>
              ))}
            </ul>
          )}
          {hasNextPage ? (
            <Button
              type="button"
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

export const Route = createFileRoute("/_app/explore")({
  head: () => ({ meta: [{ title: "Public Feed - Recipe Dock" }] }),
  component: Explore,
})
