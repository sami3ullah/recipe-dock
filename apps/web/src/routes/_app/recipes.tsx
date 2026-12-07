import { createFileRoute } from "@tanstack/react-router"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"

const MyRecipes = () => (
  <>
    <PageTitle>My Recipes</PageTitle>
    <EmptyState technique="pan" title="Your notebook is empty.">
      Start with a dish someone taught you.
    </EmptyState>
  </>
)

export const Route = createFileRoute("/_app/recipes")({
  head: () => ({ meta: [{ title: "My Recipes - Recipe Dock" }] }),
  component: MyRecipes,
})
