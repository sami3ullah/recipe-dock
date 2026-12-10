import { useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { useEffect, useState } from "react"

import { CookMode } from "../../components/cook-mode/cook-mode.tsx"
import { RecipeNotLoaded } from "../../components/recipe-not-available.tsx"
import { type RecipeDetail, recipeQuery } from "../../lib/api.ts"
import { recordRecipeOpened } from "../../lib/offline-cache.ts"
import { useOnline } from "../../lib/online.ts"

const CookRecipePage = () => {
  const { recipeId } = Route.useParams()
  const queryClient = useQueryClient()
  const online = useOnline()
  const { data, error, isPending } = useQuery({
    ...recipeQuery(recipeId),
    // Never refetch mid-cook; updates show next time the cook opens the Recipe.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  // Freeze the first loaded snapshot for this Cook Mode session so Recipe text
  // never shifts under the cook even if the cache refreshes in the background.
  const [frozen, setFrozen] = useState<{
    readonly recipeId: string
    readonly detail: RecipeDetail
  } | null>(() => (data === undefined ? null : { recipeId, detail: data }))

  if (data !== undefined && (frozen === null || frozen.recipeId !== recipeId)) {
    setFrozen({ recipeId, detail: data })
  }

  useEffect(() => {
    if (data !== undefined) {
      recordRecipeOpened(queryClient, data)
    }
  }, [data, queryClient])

  const active = frozen !== null && frozen.recipeId === recipeId ? frozen.detail : undefined

  if (active === undefined && isPending && online) {
    return (
      <div
        data-color-scheme="dark"
        className="fixed inset-0 flex items-center justify-center bg-background text-muted-foreground"
      >
        Opening Cook Mode...
      </div>
    )
  }

  if (active === undefined) {
    return (
      <main className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-10">
        <RecipeNotLoaded error={error} />
      </main>
    )
  }

  return <CookMode recipe={active.recipe} linkedRecipes={active.linkedRecipes} />
}

export const Route = createFileRoute("/_cook/recipes_/$recipeId_/cook")({
  head: () => ({ meta: [{ title: "Cook Mode - Recipe Dock" }] }),
  component: CookRecipePage,
})
