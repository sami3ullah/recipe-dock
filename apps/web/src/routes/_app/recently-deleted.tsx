import { createFileRoute } from "@tanstack/react-router"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"
import { RecentlyDeletedList } from "../../components/recently-deleted.tsx"
import { recentlyDeletedDays } from "@recipe-dock/domain/recently-deleted"

/** Recently deleted as its own page: the desktop sidebar's last item. Phone shows it at the foot of My Recipes. */
const RecentlyDeleted = () => (
  <>
    <PageTitle>Recently deleted</PageTitle>
    <p className="-mt-3 text-muted-foreground">
      Deleted recipes wait here for {recentlyDeletedDays} days, then they are erased.
    </p>
    <RecentlyDeletedList empty={<EmptyState technique="wait" title="Nothing deleted lately." />} />
  </>
)

export const Route = createFileRoute("/_app/recently-deleted")({
  head: () => ({ meta: [{ title: "Recently deleted - Recipe Dock" }] }),
  component: RecentlyDeleted,
})
