import { Button } from "@recipe-dock/ui/components/button"
import { PlusIcon, UsersIcon } from "@recipe-dock/ui/components/icons"
import { Sheet, SheetContent, SheetTitle } from "@recipe-dock/ui/components/sheet"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { useState } from "react"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"
import { GroupForm, type GroupFields } from "../../components/group-form.tsx"
import { showToast } from "../../components/undo-toast.tsx"
import { api, failureOf, type GroupSummary, myGroupsQuery } from "../../lib/api.ts"
import { OFFLINE_WRITE_MESSAGE, useOnline } from "../../lib/online.ts"

const memberCountText = (count: number) => (count === 1 ? "1 member" : `${count} members`)

const GroupRow = ({ group }: { readonly group: GroupSummary }) => (
  <Link
    to="/groups/$groupId"
    params={{ groupId: group.id }}
    className="flex flex-col gap-1 rounded-2xl border bg-card px-4 py-3.5 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
  >
    <span className="font-serif text-xl">{group.name}</span>
    <span className="flex items-center gap-2 text-sm text-muted-foreground">
      <UsersIcon className="size-3.5" aria-hidden="true" />
      {memberCountText(group.memberCount)}
    </span>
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
      void queryClient.invalidateQueries({ queryKey: ["groups"] })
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
          online
            ? "h-10 gap-2 self-start rounded-full px-4"
            : "h-10 gap-2 self-start rounded-full px-4 opacity-50"
        }
        onClick={() => {
          if (!online) {
            showToast(OFFLINE_WRITE_MESSAGE)
            return
          }
          setOpen(true)
        }}
      >
        <PlusIcon className="size-4" />
        New group
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="mx-auto max-w-xl rounded-t-3xl p-5">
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

/** The Groups tab: every Group the Member is in. */
const Groups = () => {
  const online = useOnline()
  const { data: groups, isPending, isError } = useQuery(myGroupsQuery)
  return (
    <>
      <PageTitle>Groups</PageTitle>
      <NewGroup />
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
        <ul aria-label="Your groups" className="flex flex-col gap-2">
          {groups.map((group) => (
            <li key={group.id} className="flex flex-col">
              <GroupRow group={group} />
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
