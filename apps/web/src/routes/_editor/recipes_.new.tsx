import { createFileRoute } from "@tanstack/react-router"

import { RecipeEditor } from "../../components/recipe-editor/recipe-editor.tsx"

/** "Write a recipe": the first question. The Draft is created on the first Continue. */
export const Route = createFileRoute("/_editor/recipes_/new")({
  head: () => ({ meta: [{ title: "Write a recipe - Recipe Dock" }] }),
  component: () => <RecipeEditor detail={null} screen="name" />,
})
