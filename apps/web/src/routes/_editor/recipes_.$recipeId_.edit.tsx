import { useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useEffect } from "react"

import { AppPending } from "../../components/app-pending.tsx"
import { isScreen, type Screen } from "../../components/recipe-editor/editor-model.ts"
import { RecipeEditor } from "../../components/recipe-editor/recipe-editor.tsx"
import { RecipeNotLoaded } from "../../components/recipe-not-available.tsx"
import { recipeQuery } from "../../lib/api.ts"
import { recordRecipeOpened } from "../../lib/offline-cache.ts"
import { useOnline } from "../../lib/online.ts"

const EditRecipe = () => {
  const { recipeId } = Route.useParams()
  const { screen } = Route.useSearch()
  const queryClient = useQueryClient()
  const online = useOnline()
  // Read once: the editor owns the Member's copy from here, and saves against its version.
  const { data, error, isPending } = useQuery({ ...recipeQuery(recipeId), staleTime: Infinity })

  useEffect(() => {
    if (data !== undefined) {
      recordRecipeOpened(queryClient, data)
    }
  }, [data, queryClient])

  if (isPending && online) return <AppPending />
  // Only the owner gets a suggested Visibility, so it doubles as "may edit".
  if (data === undefined || data.suggestedVisibility === null) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-5">
        <RecipeNotLoaded error={error} />
        <Link
          to="/recipes"
          className="text-center font-medium text-brand-text underline-offset-4 hover:underline"
        >
          Back to My Recipes
        </Link>
      </main>
    )
  }
  // Keyed by Recipe, so moving between screens keeps the Member's unsaved typing.
  return (
    <RecipeEditor
      key={recipeId}
      detail={data}
      screen={screen ?? "review"}
      explicitScreen={screen !== undefined}
    />
  )
}

export const Route = createFileRoute("/_editor/recipes_/$recipeId_/edit")({
  validateSearch: (search: Record<string, unknown>): { screen?: Screen } =>
    isScreen(search["screen"]) ? { screen: search["screen"] } : {},
  head: () => ({ meta: [{ title: "Edit recipe - Recipe Dock" }] }),
  component: EditRecipe,
})
