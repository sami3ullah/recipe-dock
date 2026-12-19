import { daysLeft } from "@recipe-dock/domain/recently-deleted"
import { Button } from "@recipe-dock/ui/components/button"
import { RotateCcwIcon, Trash2Icon } from "@recipe-dock/ui/components/icons"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { type ReactNode, useState } from "react"

import { api, type DeletedRecipe, recentlyDeletedQuery } from "../lib/api.ts"
import { queryKeys } from "../lib/query-keys.ts"
import { ConfirmSheet } from "./confirm-sheet.tsx"

const daysLeftText = (purgeAt: number) => {
  const days = daysLeft(purgeAt, Date.now())
  if (days === 0) return "Erased today"
  return days === 1 ? "1 day left" : `${days} days left`
}

const titleOf = ({ title }: DeletedRecipe) => (title.trim() === "" ? "Untitled recipe" : title)

/**
 * The Member's Deleted Recipes, with days left before they are erased,
 * Restore and Delete forever. Renders nothing while the list is empty, so
 * it can sit at the foot of My Recipes.
 */
export const RecentlyDeletedList = ({ empty }: { readonly empty?: ReactNode }) => {
  const queryClient = useQueryClient()
  const { data } = useQuery(recentlyDeletedQuery)
  const [erasing, setErasing] = useState<DeletedRecipe | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)

  const run = async (action: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    setFailed(false)
    try {
      await action()
      await queryClient.invalidateQueries({ queryKey: queryKeys.recipes.all })
      setErasing(null)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  if (data === undefined) return null
  if (data.recipes.length === 0) return empty ?? null

  return (
    <>
      {failed && erasing === null ? (
        <p role="alert" className="text-sm text-destructive">
          That didn't work. Please try again.
        </p>
      ) : null}
      <ul aria-label="Recently deleted" className="flex flex-col gap-2">
        {data.recipes.map((recipe) => (
          <li
            key={recipe.id}
            className="flex items-center gap-3 rounded-2xl border bg-card px-4 py-3"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-serif text-lg">{titleOf(recipe)}</span>
              <span className="text-sm text-muted-foreground">{daysLeftText(recipe.purgeAt)}</span>
            </span>
            <Button
              type="button"
              variant="outline"
              className="h-10 gap-2 rounded-full px-4"
              onClick={() =>
                void run(() => api.recipes.restore({ params: { recipeId: recipe.id } }))
              }
            >
              <RotateCcwIcon className="size-4" />
              Restore
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="icon-lg"
              className="rounded-full"
              aria-label="Delete forever"
              onClick={() => {
                setFailed(false)
                setErasing(recipe)
              }}
            >
              <Trash2Icon />
            </Button>
          </li>
        ))}
      </ul>

      <ConfirmSheet
        open={erasing !== null}
        title="Delete forever?"
        action="Delete forever"
        danger
        busy={busy}
        failed={failed}
        onConfirm={() => {
          const recipe = erasing
          if (recipe === null) return
          void run(() => api.recipes.deleteForever({ params: { recipeId: recipe.id } }))
        }}
        onClose={() => setErasing(null)}
      >
        <p>
          {erasing === null ? "" : titleOf(erasing)} is erased now, with everything attached to it.
          This can't be undone.
        </p>
      </ConfirmSheet>
    </>
  )
}
