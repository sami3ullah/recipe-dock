import { Button } from "@recipe-dock/ui/components/button"
import { ChevronLeftIcon } from "@recipe-dock/ui/components/icons"
import { Sheet, SheetContent, SheetTitle } from "@recipe-dock/ui/components/sheet"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { type LinkedRecipe, recipeQuery } from "../lib/api.ts"
import { useOnline } from "../lib/online.ts"
import { timeText, yieldText } from "../lib/recipe-text.ts"
import { EmptyState } from "./empty-state.tsx"
import { MemberLink } from "./member-link.tsx"
import { type HowToMake, RecipeBody } from "./recipe-body.tsx"
import { RecipeNotLoaded } from "./recipe-not-available.tsx"

const titleOf = (title: string) => (title.trim() === "" ? "Untitled recipe" : title)

const LinkedRecipeView = ({
  link,
  onHowToMake,
}: {
  readonly link: LinkedRecipe
  readonly onHowToMake: HowToMake
}) => {
  const online = useOnline()
  const { data, error, isPending } = useQuery({
    ...recipeQuery(link.id),
    enabled: link.access === "full",
  })

  if (link.access === "notShared") {
    return (
      <>
        <SheetTitle className="sr-only">Not shared with you</SheetTitle>
        <EmptyState technique="wait" title="This one hasn't been shared with you">
          The cook keeps this recipe to themselves for now.
        </EmptyState>
      </>
    )
  }
  if (isPending && online) {
    return (
      <>
        <SheetTitle className="font-serif text-3xl">{titleOf(link.title ?? "")}</SheetTitle>
        <p className="text-muted-foreground">Opening recipe...</p>
      </>
    )
  }
  if (data === undefined) {
    return (
      <>
        <SheetTitle className="sr-only">Recipe</SheetTitle>
        <RecipeNotLoaded error={error} />
      </>
    )
  }

  const { recipe, author, linkedRecipes } = data
  const meta = [yieldText(recipe.yield), timeText(recipe.totalTime)].filter((t) => t !== "")
  return (
    <>
      <div className="flex flex-col gap-1">
        <SheetTitle className="font-serif text-3xl">{titleOf(recipe.title)}</SheetTitle>
        <p className="text-sm text-muted-foreground">
          by <MemberLink memberId={author.id}>{author.displayName}</MemberLink>
          {meta.length === 0 ? null : ` · ${meta.join(" · ")}`}
        </p>
      </div>
      {recipe.description === "" ? null : (
        <p className="text-base text-muted-foreground">{recipe.description}</p>
      )}
      <RecipeBody
        recipe={recipe}
        links={linkedRecipes}
        onHowToMake={onHowToMake}
        headingLevel={3}
      />
    </>
  )
}

/**
 * "How to make": opens a Linked Recipe over the Recipe the cook is on, with
 * a way back to where they were. Linked Recipes inside it open on top, and
 * each Back returns one level.
 */
export const useLinkedRecipeSheet = (outerTitle: string) => {
  const [stack, setStack] = useState<ReadonlyArray<LinkedRecipe>>([])
  const open: HowToMake = (link) => setStack((current) => [...current, link])
  const top = stack.at(-1)
  const below = stack.at(-2)
  const backTo = below === undefined ? outerTitle : titleOf(below.title ?? "")

  const sheet = (
    <Sheet open={top !== undefined} onOpenChange={(next) => (next ? undefined : setStack([]))}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="mx-auto max-h-[92dvh] w-full max-w-2xl gap-5 overflow-y-auto rounded-t-3xl p-5"
      >
        <div>
          <Button
            type="button"
            variant="ghost"
            className="-ml-3 gap-1"
            onClick={() => setStack((current) => current.slice(0, -1))}
          >
            <ChevronLeftIcon />
            Back to {titleOf(backTo)}
          </Button>
        </div>
        {top === undefined ? null : (
          <LinkedRecipeView key={`${stack.length}:${top.id}`} link={top} onHowToMake={open} />
        )}
      </SheetContent>
    </Sheet>
  )
  return { open, sheet }
}
