import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"
import { FilteredRecipeList } from "../../components/filters/filtered-recipe-list.tsx"
import { RecipeFilterControls } from "../../components/filters/recipe-filter-controls.tsx"
import { useRecipeFilters } from "../../components/filters/use-recipe-filters.ts"
import { MemberAvatar } from "../../components/member-avatar.tsx"
import { filteredRecipesQuery, isNotFound, memberProfileQuery } from "../../lib/api.ts"
import { countryName } from "../../lib/countries.ts"

/**
 * A read-only Member Profile: name, avatar (initials without a photo),
 * country, and the Member's Recipes the viewer can see. Signed-in only and
 * never indexed, like everything under the app shell.
 */
const MemberProfileContent = ({ memberId }: { readonly memberId: string }) => {
  const controller = useRecipeFilters()
  const { data: member, error, isPending } = useQuery(memberProfileQuery(memberId))
  const recipesQuery = useQuery({
    ...filteredRecipesQuery(controller.filters, controller.page, { kind: "member", memberId }),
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

      <RecipeFilterControls
        heading={<h2 className="font-serif text-2xl">Recipes</h2>}
        controller={controller}
        data={recipesQuery.data}
      />

      {recipesQuery.isPending && recipesQuery.data === undefined ? (
        <p className="text-muted-foreground">Loading recipes...</p>
      ) : null}
      {recipesQuery.isError && recipesQuery.data === undefined ? (
        <EmptyState technique="wait" title="These recipes didn't load.">
          Please try again in a moment.
        </EmptyState>
      ) : null}

      {recipesQuery.data !== undefined ? (
        <FilteredRecipeList
          recipes={recipesQuery.data.items}
          page={recipesQuery.data.page}
          totalPages={recipesQuery.data.totalPages}
          hasActiveFilters={controller.hasAnyActive}
          onClearAll={controller.handleClearAll}
          onPageChange={controller.setPage}
          listLabel={`${member.displayName}'s Recipes`}
          emptyTechnique="bowl"
          emptyTitle="No recipes to show yet."
          emptyBody={`Recipes ${member.displayName} shares with you will show up here.`}
        />
      ) : null}
    </>
  )
}

const MemberProfile = () => {
  const { memberId } = Route.useParams()
  return <MemberProfileContent key={memberId} memberId={memberId} />
}

export const Route = createFileRoute("/_app/members/$memberId")({
  head: () => ({ meta: [{ title: "Member - Recipe Dock" }] }),
  component: MemberProfile,
})
