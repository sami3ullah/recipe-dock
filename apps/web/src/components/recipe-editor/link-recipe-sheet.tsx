import { Badge } from "@recipe-dock/ui/components/badge"
import { Button } from "@recipe-dock/ui/components/button"
import { Input } from "@recipe-dock/ui/components/input"
import { Sheet, SheetContent, SheetTitle } from "@recipe-dock/ui/components/sheet"
import { useInfiniteQuery } from "@tanstack/react-query"
import { useDeferredValue, useState } from "react"

import { linkableRecipesQuery, type RecipeSummary } from "../../lib/api.ts"

/**
 * "Link a recipe": every Recipe the Member can see, including another
 * Member's, narrowed by title. The Recipe being edited isn't offered.
 */
export const LinkRecipeSheet = ({
  open,
  currentRecipeId,
  onPick,
  onClose,
}: {
  readonly open: boolean
  readonly currentRecipeId: string | null
  readonly onPick: (recipe: RecipeSummary) => void
  readonly onClose: () => void
}) => {
  const [query, setQuery] = useState("")
  const deferred = useDeferredValue(query.trim())
  const { data, isPending, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
    ...linkableRecipesQuery(deferred),
    enabled: open,
  })
  const recipes = (data?.pages ?? [])
    .flatMap((page) => page.recipes)
    .filter(({ id }) => id !== currentRecipeId)

  return (
    <Sheet open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="mx-auto max-h-[85dvh] max-w-xl rounded-t-3xl p-5 pb-[max(env(safe-area-inset-bottom,0px),1.25rem)]"
      >
        <div className="flex items-center justify-between">
          <SheetTitle className="font-serif text-2xl">Link a recipe</SheetTitle>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </div>
        <Input
          aria-label="Find a recipe"
          placeholder="Find a recipe"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          autoComplete="off"
          className="h-11 text-base md:text-base"
        />
        <div className="-mx-1 flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-1">
          {isPending ? (
            <p className="py-4 text-muted-foreground">Looking...</p>
          ) : recipes.length === 0 ? (
            <p className="py-4 text-muted-foreground">No recipes match that yet.</p>
          ) : (
            <ul aria-label="Recipes you can link" className="flex flex-col divide-y">
              {recipes.map((recipe) => (
                <li key={recipe.id}>
                  <button
                    type="button"
                    onClick={() => onPick(recipe)}
                    className="flex w-full items-center justify-between gap-3 px-1 py-3 text-left text-base hover:bg-muted"
                  >
                    <span>{recipe.title.trim() === "" ? "Untitled recipe" : recipe.title}</span>
                    {recipe.state === "draft" ? <Badge variant="secondary">Draft</Badge> : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {hasNextPage ? (
            <Button
              type="button"
              variant="ghost"
              disabled={isFetchingNextPage}
              onClick={() => void fetchNextPage()}
            >
              Show more
            </Button>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}
