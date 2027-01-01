import { Button } from "@recipe-dock/ui/components/button"
import {
  BookOpenIcon,
  ChevronRightIcon,
  PlusIcon,
  UsersIcon,
} from "@recipe-dock/ui/components/icons"
import { Sheet, SheetContent, SheetTitle } from "@recipe-dock/ui/components/sheet"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { useState } from "react"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"
import { GroupForm, type GroupFields } from "../../components/group-form.tsx"
import { showToast } from "../../components/undo-toast.tsx"
import { api, failureOf, type GroupSummary, meQuery, myGroupsQuery } from "../../lib/api.ts"
import { OFFLINE_WRITE_MESSAGE, useOnline } from "../../lib/online.ts"
import { queryKeys } from "../../lib/query-keys.ts"

const memberCountText = (count: number) => (count === 1 ? "1 member" : `${count} members`)
const recipeCountText = (count: number) => (count === 1 ? "1 recipe" : `${count} recipes`)

const GroupCard = ({
  group,
  isAdmin,
}: {
  readonly group: GroupSummary
  readonly isAdmin: boolean
}) => (
  <Link
    to="/groups/$groupId"
    params={{ groupId: group.id }}
    className="group flex h-full flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 transition-[transform,border-color,background-color] duration-[140ms] ease-[cubic-bezier(0.23,1,0.32,1)] outline-none hover:border-line-strong focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100"
  >
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sunken text-brand-text">
          <UsersIcon className="size-5" aria-hidden="true" />
        </span>
        {isAdmin ? (
          <span className="rounded-full bg-blush px-2.5 py-0.5 text-[11px] font-semibold text-brand-text dark:bg-accent">
            Admin
          </span>
        ) : null}
      </div>

      <div className="flex flex-col gap-1">
        <span className="font-serif text-xl leading-snug text-foreground transition-colors group-hover:text-brand-text">
          {group.name}
        </span>
        {group.description.trim() === "" ? null : (
          <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
            {group.description}
          </p>
        )}
      </div>
    </div>

    <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-3 text-xs font-medium text-muted-foreground tabular-nums">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-1.5">
          <UsersIcon className="size-3.5" aria-hidden="true" />
          {memberCountText(group.memberCount)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <BookOpenIcon className="size-3.5" aria-hidden="true" />
          {recipeCountText(group.recipeCount)}
        </span>
      </div>
      <ChevronRightIcon
        className="size-4 shrink-0 text-muted-foreground/60 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
        aria-hidden="true"
      />
    </div>
  </Link>
)

/** "New group": name and description in a sheet, then straight to the new Group Page. */
const NewGroup = () => {
  const online = useOnline()
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const create = useMutation({
    mutationFn: (fields: GroupFields) => api.groups.create({ payload: fields }),
    onSuccess: (group) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.groups.all })
      void navigate({ to: "/groups/$groupId", params: { groupId: group.id } })
    },
  })
  const limit = failureOf<"groups", "create", "GroupLimitReached">(
    create.error,
    "GroupLimitReached",
  )

  return (
    <>
      <Button
        type="button"
        size="lg"
        aria-disabled={!online || undefined}
        className={
          online ? "h-10 gap-2 rounded-full px-4" : "h-10 gap-2 rounded-full px-4 opacity-50"
        }
        onClick={() => {
          if (!online) {
            showToast(OFFLINE_WRITE_MESSAGE)
            return
          }
          setOpen(true)
        }}
      >
        <PlusIcon className="size-4" aria-hidden="true" />
        New group
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          className="mx-auto max-w-xl overscroll-contain rounded-t-3xl p-5"
        >
          <SheetTitle className="font-serif text-2xl">New group</SheetTitle>
          {limit === undefined ? null : (
            <p role="alert" className="text-sm text-destructive">
              {limit.limit === "adminOf"
                ? "You already look after 20 groups. Hand one over to start another."
                : "You're already in 50 groups. Leave one to start another."}
            </p>
          )}
          <GroupForm
            initial={{ name: "", description: "" }}
            submitLabel="Create group"
            busy={create.isPending}
            failed={create.isError && limit === undefined}
            onSubmit={(fields) => create.mutate(fields)}
          />
        </SheetContent>
      </Sheet>
    </>
  )
}

/** The Groups tab: side-by-side cards for every Group the Member is in. */
const Groups = () => {
  const online = useOnline()
  const { data: me } = useQuery(meQuery)
  const { data: groups, isPending, isError } = useQuery(myGroupsQuery)
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border/80 pb-4">
        <PageTitle>Groups</PageTitle>
        <NewGroup />
      </div>
      {isPending && online ? <p className="text-muted-foreground">Opening your groups...</p> : null}
      {isPending && !online ? (
        <EmptyState technique="wait" title="You're offline.">
          Open Groups with a connection and it will stay ready offline.
        </EmptyState>
      ) : null}
      {isError ? (
        <EmptyState technique="wait" title="Your groups didn't load.">
          Please try again in a moment.
        </EmptyState>
      ) : null}
      {groups?.length === 0 ? (
        <EmptyState technique="pot" title="No groups yet.">
          A family is just a group. Share recipes with the people you cook for.
        </EmptyState>
      ) : null}
      {groups === undefined || groups.length === 0 ? null : (
        <ul
          aria-label="Your groups"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {groups.map((group) => (
            <li key={group.id} className="min-w-0">
              <GroupCard group={group} isAdmin={me?.id === group.adminId} />
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

export const Route = createFileRoute("/_app/groups")({
  head: () => ({ meta: [{ title: "Groups - Recipe Dock" }] }),
  component: Groups,
})
