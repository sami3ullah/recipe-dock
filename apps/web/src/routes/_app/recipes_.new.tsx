import { createFileRoute } from "@tanstack/react-router"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"

/** The create entry point every tab links to. The editor replaces this screen. */
const WriteRecipe = () => (
  <>
    <PageTitle>Write a recipe</PageTitle>
    <EmptyState technique="knife" title="The editor is on its way.">
      Soon you'll write a recipe here, one question at a time.
    </EmptyState>
  </>
)

export const Route = createFileRoute("/_app/recipes_/new")({
  head: () => ({ meta: [{ title: "Write a recipe - Recipe Dock" }] }),
  component: WriteRecipe,
})
