import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"

import { CookMode } from "../../components/cook-mode/cook-mode.tsx"
import { RecipeNotLoaded } from "../../components/recipe-not-available.tsx"
import { recipeQuery } from "../../lib/api.ts"

const CookRecipePage = () => {
  const { recipeId } = Route.useParams()
  const { data, error, isPending } = useQuery(recipeQuery(recipeId))

  if (isPending) {
    return (
      <div
        data-color-scheme="dark"
        className="fixed inset-0 flex items-center justify-center bg-background text-muted-foreground"
      >
        Opening Cook Mode...
      </div>
    )
  }

  if (data === undefined) {
    return (
      <main className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-10">
        <RecipeNotLoaded error={error} />
      </main>
    )
  }

  return <CookMode recipe={data.recipe} linkedRecipes={data.linkedRecipes} />
}

export const Route = createFileRoute("/_cook/recipes_/$recipeId_/cook")({
  head: () => ({ meta: [{ title: "Cook Mode - Recipe Dock" }] }),
  component: CookRecipePage,
})
