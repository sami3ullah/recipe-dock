import { createFileRoute } from "@tanstack/react-router"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"

const Groups = () => (
  <>
    <PageTitle>Groups</PageTitle>
    <EmptyState technique="pot" title="No groups yet.">
      A family is just a group. Share recipes with the people you cook for.
    </EmptyState>
  </>
)

export const Route = createFileRoute("/_app/groups")({
  head: () => ({ meta: [{ title: "Groups - Recipe Dock" }] }),
  component: Groups,
})
