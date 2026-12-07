import { createFileRoute } from "@tanstack/react-router"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"

const Explore = () => (
  <>
    <PageTitle>Explore</PageTitle>
    <EmptyState technique="sprinkle" title="Nothing public yet.">
      Recipes members share with everyone will show up here, newest first.
    </EmptyState>
  </>
)

export const Route = createFileRoute("/_app/explore")({
  head: () => ({ meta: [{ title: "Explore - Recipe Dock" }] }),
  component: Explore,
})
