import type { TotalTimeRange } from "@recipe-dock/domain/recipe-total-time"
import { Button } from "@recipe-dock/ui/components/button"
import { GlobeIcon, LockIcon, UsersIcon } from "@recipe-dock/ui/components/icons"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useState } from "react"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"
import { MemberAvatar } from "../../components/member-avatar.tsx"
import { CoverPhoto } from "../../components/recipe-view.tsx"
import { TotalTimeChips } from "../../components/total-time-chips.tsx"
import {
  isNotFound,
  memberProfileQuery,
  memberRecipesQuery,
  type RecipeSummary,
} from "../../lib/api.ts"
import { countryName } from "../../lib/countries.ts"
import { timeText, yieldText } from "../../lib/recipe-text.ts"

const rowClass =
  "flex items-center gap-3 rounded-2xl border bg-card p-2.5 pr-4 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"

const MemberRecipeRow = ({ recipe }: { readonly recipe: RecipeSummary }) => {
  const title = recipe.title.trim() === "" ? "Untitled recipe" : recipe.title
  const meta = [yieldText(recipe.yield), timeText(recipe.totalTime)].filter((t) => t !== "")
  return (
    <Link to="/recipes/$recipeId" params={{ recipeId: recipe.id }} className={rowClass}>
      <CoverPhoto
        recipeId={recipe.id}
        photoId={recipe.coverPhotoId}
        copy="small"
        className="size-16 shrink-0 rounded-xl"
      />
      <span className="flex min-w-0 flex-col gap-1">
        <span className="font-serif text-xl">{title}</span>
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          {recipe.visibility === "public" ? (
            <GlobeIcon className="size-3.5" aria-label="Public" />
          ) : recipe.visibility === "group" ? (
            <UsersIcon className="size-3.5" aria-label="Groups" />
          ) : (
            <LockIcon className="size-3.5" aria-label="Private" />
          )}
          {meta.join(" · ")}
        </span>
      </span>
    </Link>
  )
}

/**
 * A read-only Member Profile: name, avatar (initials without a photo),
 * country, and the Member's Recipes the viewer can see. Signed-in only and
 * never indexed, like everything under the app shell.
 */
const MemberProfile = () => {
  const { memberId } = Route.useParams()
  const [totalTime, setTotalTime] = useState<TotalTimeRange | null>(null)
  const { data: member, error, isPending } = useQuery(memberProfileQuery(memberId))
  const recipesQuery = useInfiniteQuery({
    ...memberRecipesQuery(memberId, totalTime),
    enabled: member !== undefined,
  })

  if (isPending) return <p className="text-muted-foreground">Opening profile...</p>
  if (member === undefined) {
    return (
      <EmptyState
        technique="wait"
        title={isNotFound(error) ? "We couldn't find this member." : "This profile didn't load."}
      >
        {isNotFound(error) ? "They may have left Recipe Dock." : "Please try again in a moment."}
      </EmptyState>
    )
  }

  const recipes = recipesQuery.data?.pages.flatMap((page) => page.recipes)

  return (
    <>
      <header className="flex items-center gap-4">
        <MemberAvatar member={member} className="size-16 text-xl" />
        <div className="flex flex-col gap-1">
          <PageTitle>{member.displayName}</PageTitle>
          {member.country === null ? null : (
            <p className="text-muted-foreground">{countryName(member.country)}</p>
          )}
        </div>
      </header>
      <div className="flex flex-col gap-3">
        <h2 className="font-serif text-2xl">Recipes</h2>
        <TotalTimeChips value={totalTime} onChange={setTotalTime} />
      </div>
      {recipesQuery.isPending ? <p className="text-muted-foreground">Loading recipes...</p> : null}
      {recipesQuery.isError ? (
        <EmptyState technique="wait" title="These recipes didn't load.">
          Please try again in a moment.
        </EmptyState>
      ) : null}
      {recipes?.length === 0 ? (
        totalTime === null ? (
          <EmptyState technique="bowl" title="No recipes to show yet.">
            Recipes {member.displayName} shares with you will show up here.
          </EmptyState>
        ) : (
          <EmptyState technique="bowl" title="No recipes in this time.">
            Tap the selected chip again to see all of {member.displayName}&apos;s recipes.
          </EmptyState>
        )
      ) : null}
      {recipes === undefined || recipes.length === 0 ? null : (
        <ul aria-label={`${member.displayName}'s Recipes`} className="flex flex-col gap-2">
          {recipes.map((recipe) => (
            <li key={recipe.id} className="flex flex-col">
              <MemberRecipeRow recipe={recipe} />
            </li>
          ))}
        </ul>
      )}
      {recipesQuery.hasNextPage ? (
        <Button
          variant="outline"
          size="lg"
          className="h-10 self-center px-5"
          onClick={() =>
            recipesQuery.isFetchingNextPage ? undefined : void recipesQuery.fetchNextPage()
          }
        >
          Show more
        </Button>
      ) : null}
    </>
  )
}

export const Route = createFileRoute("/_app/members/$memberId")({
  head: () => ({ meta: [{ title: "Member - Recipe Dock" }] }),
  component: MemberProfile,
})
