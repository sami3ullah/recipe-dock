import { Button } from "@recipe-dock/ui/components/button"
import { ChevronLeftIcon } from "@recipe-dock/ui/components/icons"
import { Sheet, SheetContent, SheetTitle } from "@recipe-dock/ui/components/sheet"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { type LinkedRecipe, recipeQuery } from "../lib/api.ts"
import { setScaledYield, useCookRecipeState } from "../lib/cook-state.ts"
import { useOnline } from "../lib/online.ts"
import { scaledForLine, timeText, type YieldScale } from "../lib/recipe-text.ts"
import { EmptyState } from "./empty-state.tsx"
import { MemberLink } from "./member-link.tsx"
import { type HowToMake, RecipeBody } from "./recipe-body.tsx"
import { RecipeNotLoaded } from "./recipe-not-available.tsx"
import { YieldStepper } from "./yield-stepper.tsx"

const titleOf = (title: string) => (title.trim() === "" ? "Untitled recipe" : title)

const LinkedRecipeView = ({
  link,
  outerTitle,
  outerScaled,
  onHowToMake,
}: {
  readonly link: LinkedRecipe
  readonly outerTitle: string
  readonly outerScaled: boolean
  readonly onHowToMake: HowToMake
}) => {
  const online = useOnline()
  const { data, error, isPending } = useQuery({
    ...recipeQuery(link.id),
    enabled: link.access === "full",
  })
  const cookState = useCookRecipeState(link.id)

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
  const time = timeText(recipe.totalTime)
  const scale: YieldScale | null =
    recipe.yield !== null &&
    cookState.scaledYield !== null &&
    cookState.scaledYield !== recipe.yield.count
      ? { base: recipe.yield.count, scaled: cookState.scaledYield }
      : null
  const scaledLine =
    recipe.yield !== null && scale !== null ? scaledForLine(recipe.yield, scale.scaled) : null

  return (
    <>
      <div className="flex flex-col gap-2">
        <SheetTitle className="font-serif text-3xl">{titleOf(recipe.title)}</SheetTitle>
        <p className="text-sm text-muted-foreground">
          by <MemberLink memberId={author.id}>{author.displayName}</MemberLink>
          {time === "" ? null : ` · ${time}`}
        </p>
        {recipe.yield === null ? null : (
          <YieldStepper
            baseYield={recipe.yield}
            scaledCount={cookState.scaledYield}
            onChange={(next) => setScaledYield(recipe.id, next)}
          />
        )}
        {outerScaled ? (
          <p data-testid="linked-recipe-yield-note" className="text-xs text-muted-foreground">
            Shown at its own yield — scaling {titleOf(outerTitle)} doesn&apos;t change this recipe.
          </p>
        ) : null}
      </div>
      {recipe.description === "" ? null : (
        <p className="text-base text-muted-foreground">{recipe.description}</p>
      )}
      <RecipeBody
        recipe={recipe}
        links={linkedRecipes}
        onHowToMake={onHowToMake}
        scale={scale}
        scaledLine={scaledLine}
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
export const useLinkedRecipeSheet = (outerTitle: string, outerScaled = false) => {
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
        className="mx-auto max-h-[92dvh] w-full max-w-2xl gap-5 overflow-y-auto rounded-t-3xl p-5 pb-[max(env(safe-area-inset-bottom,0px),1.5rem)]"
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
          <LinkedRecipeView
            key={`${stack.length}:${top.id}`}
            link={top}
            outerTitle={backTo}
            outerScaled={stack.length === 1 ? outerScaled : false}
            onHowToMake={open}
          />
        )}
      </SheetContent>
    </Sheet>
  )
  return { open, sheet }
}
