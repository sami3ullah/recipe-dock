import { Button } from "@recipe-dock/ui/components/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@recipe-dock/ui/components/sheet"
import { Link } from "@tanstack/react-router"
import { useState } from "react"

import { api, type Recipe, type Visibility } from "../../lib/api.ts"

const titleOf = (recipe: Recipe) => (recipe.title.trim() === "" ? "Untitled recipe" : recipe.title)

/**
 * The skippable "share it too?" prompt, shown after the owner publishes or
 * shares a Recipe whose own Linked Recipes don't reach the same people.
 * Sharing publishes each with the same Visibility; a Draft that fails its
 * Publish Checks stays as it is and is named, with a way to finish it.
 */
export const ShareItTooSheet = ({
  links,
  visibility,
  groupIds,
  onDone,
}: {
  readonly links: ReadonlyArray<Recipe>
  readonly visibility: Visibility
  readonly groupIds: ReadonlyArray<string>
  readonly onDone: () => void
}) => {
  const [busy, setBusy] = useState(false)
  const [notShared, setNotShared] = useState<ReadonlyArray<Recipe> | null>(null)

  const share = async () => {
    if (busy) return
    setBusy(true)
    const results = await Promise.allSettled(
      links.map((link) =>
        api.recipes.publish({
          params: { recipeId: link.id },
          payload: {
            baseVersion: link.version,
            visibility,
            groupIds:
              visibility === "group"
                ? [...new Set([...link.groupIds, ...groupIds])]
                : visibility === "public"
                  ? link.groupIds
                  : [],
          },
        }),
      ),
    )
    setBusy(false)
    const failed = links.filter((_, i) => results[i]?.status === "rejected")
    if (failed.length === 0) onDone()
    else setNotShared(failed)
  }

  const one = links.length === 1
  return (
    <Sheet open onOpenChange={(open) => (open ? undefined : onDone())}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="mx-auto max-w-xl rounded-t-3xl p-5"
      >
        <SheetTitle className="font-serif text-2xl">Share it too?</SheetTitle>
        {notShared === null ? (
          <>
            <SheetDescription className="text-base">
              {one
                ? "This recipe links to one of yours that not everyone who sees it can open."
                : "This recipe links to some of yours that not everyone who sees it can open."}
            </SheetDescription>
            <ul aria-label="Linked recipes to share" className="flex flex-col divide-y">
              {links.map((link) => (
                <li key={link.id} className="py-2.5 text-base">
                  {titleOf(link)}
                  {link.state === "draft" ? (
                    <span className="text-muted-foreground"> (still a Draft)</span>
                  ) : null}
                </li>
              ))}
            </ul>
            <div className="flex flex-col gap-2">
              <Button
                type="button"
                size="lg"
                className="h-12 text-base"
                aria-busy={busy || undefined}
                onClick={() => void share()}
              >
                {one ? "Share it too" : "Share them too"}
              </Button>
              <Button type="button" variant="ghost" size="lg" onClick={onDone}>
                Skip
              </Button>
            </div>
          </>
        ) : (
          <>
            <SheetDescription className="text-base">
              These need finishing before they can be shared:
            </SheetDescription>
            <ul aria-label="Linked recipes not shared" className="flex flex-col divide-y">
              {notShared.map((link) => (
                <li key={link.id} className="flex items-baseline justify-between gap-3 py-2.5">
                  <span className="text-base">{titleOf(link)}</span>
                  <Link
                    to="/recipes/$recipeId/edit"
                    params={{ recipeId: link.id }}
                    search={{ screen: "review" }}
                    className="text-sm font-semibold text-brand-text underline-offset-4 hover:underline"
                  >
                    Finish it
                  </Link>
                </li>
              ))}
            </ul>
            <Button type="button" size="lg" className="h-12 text-base" onClick={onDone}>
              Done
            </Button>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
