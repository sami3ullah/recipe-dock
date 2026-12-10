import type { TotalTimeRange } from "@recipe-dock/domain/recipe-total-time"
import { Badge } from "@recipe-dock/ui/components/badge"
import { Button } from "@recipe-dock/ui/components/button"
import { Input } from "@recipe-dock/ui/components/input"
import { Label } from "@recipe-dock/ui/components/label"
import { Sheet, SheetContent, SheetTitle } from "@recipe-dock/ui/components/sheet"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { type ReactNode, useState } from "react"

import { PageTitle } from "../../components/app-shell.tsx"
import { EmptyState } from "../../components/empty-state.tsx"
import { GroupForm } from "../../components/group-form.tsx"
import { MemberAvatar } from "../../components/member-avatar.tsx"
import { MemberLink } from "../../components/member-link.tsx"
import { RecipeSearchToolbar, SearchResultsView } from "../../components/recipe-search.tsx"
import {
  api,
  type GroupDetail,
  groupQuery,
  groupRecipesQuery,
  isNotFound,
  meQuery,
  type SharedRecipe,
} from "../../lib/api.ts"
import { timeText, yieldText } from "../../lib/recipe-text.ts"

type Member = GroupDetail["members"][number]["member"]

const inviteUrl = (token: string) => `${window.location.origin}/join/${token}`

const Section = ({
  id,
  title,
  action,
  children,
}: {
  readonly id: string
  readonly title: string
  readonly action?: ReactNode
  readonly children: ReactNode
}) => (
  <section aria-labelledby={id} className="flex flex-col gap-3">
    <div className="flex items-baseline justify-between gap-3">
      <h2 id={id} className="font-serif text-2xl">
        {title}
      </h2>
      {action}
    </div>
    {children}
  </section>
)

/** A bottom sheet asking to confirm one action. */
const Confirm = ({
  open,
  title,
  confirmLabel,
  busy,
  disabled = false,
  destructive = false,
  onConfirm,
  onClose,
  children,
}: {
  readonly open: boolean
  readonly title: string
  readonly confirmLabel: string
  readonly busy: boolean
  readonly disabled?: boolean
  readonly destructive?: boolean
  readonly onConfirm: () => void
  readonly onClose: () => void
  readonly children?: ReactNode
}) => (
  <Sheet open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
    <SheetContent side="bottom" className="mx-auto max-w-xl rounded-t-3xl p-5">
      <SheetTitle className="font-serif text-2xl">{title}</SheetTitle>
      {children}
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="lg" className="h-11 flex-1" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          variant={destructive ? "destructive" : "default"}
          size="lg"
          className="h-11 flex-1"
          disabled={busy || disabled}
          onClick={onConfirm}
        >
          {confirmLabel}
        </Button>
      </div>
    </SheetContent>
  </Sheet>
)

/** The invite link every member may share; only the Group Admin can reset it. */
const InviteLink = ({
  group,
  isAdmin,
  onChanged,
}: {
  readonly group: GroupDetail
  readonly isAdmin: boolean
  readonly onChanged: (group: GroupDetail) => void
}) => {
  const [copied, setCopied] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const reset = useMutation({
    mutationFn: () => api.groups.resetInvite({ params: { groupId: group.id } }),
    onSuccess: (updated) => {
      onChanged(updated)
      setConfirming(false)
      setCopied(false)
    },
  })
  const url = inviteUrl(group.inviteToken)
  return (
    <Section id="invite-heading" title="Invite link">
      <p className="text-muted-foreground">Anyone with this link can join. It never expires.</p>
      <div className="flex gap-2">
        <Input
          readOnly
          aria-label="Invite link"
          value={url}
          onFocus={(event) => event.currentTarget.select()}
          className="h-10"
        />
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-10 px-4"
          onClick={() =>
            void navigator.clipboard.writeText(url).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      {isAdmin ? (
        <Button
          type="button"
          variant="ghost"
          className="self-start px-0 text-muted-foreground underline-offset-4 hover:underline"
          onClick={() => setConfirming(true)}
        >
          Reset invite link
        </Button>
      ) : null}
      <Confirm
        open={confirming}
        title="Reset the invite link?"
        confirmLabel="Reset link"
        busy={reset.isPending}
        onConfirm={() => reset.mutate()}
        onClose={() => setConfirming(false)}
      >
        <p className="text-muted-foreground">
          The old link stops working. Members already in the group stay.
        </p>
      </Confirm>
    </Section>
  )
}

const RecipeRow = ({
  shared,
  isAdmin,
  onRemove,
}: {
  readonly shared: SharedRecipe
  readonly isAdmin: boolean
  readonly onRemove: () => void
}) => {
  const { recipe, author } = shared
  const meta = [yieldText(recipe.yield), timeText(recipe.totalTime)].filter((t) => t !== "")
  return (
    <div className="flex items-start gap-3 rounded-2xl border bg-card px-4 py-3.5">
      <div className="flex flex-1 flex-col gap-1">
        <Link
          to="/recipes/$recipeId"
          params={{ recipeId: recipe.id }}
          className="font-serif text-xl underline-offset-4 hover:underline"
        >
          {recipe.title}
        </Link>
        <span className="text-sm text-muted-foreground">
          by <MemberLink memberId={author.id}>{author.displayName}</MemberLink>
          {meta.length === 0 ? null : ` · ${meta.join(" · ")}`}
        </span>
      </div>
      {isAdmin ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`Remove ${recipe.title} from the group`}
          onClick={onRemove}
        >
          Remove
        </Button>
      ) : null}
    </div>
  )
}

/** Every Recipe shared to the Group, newest shared first. */
const GroupRecipes = ({
  groupId,
  isAdmin,
}: {
  readonly groupId: string
  readonly isAdmin: boolean
}) => {
  const queryClient = useQueryClient()
  const [query, setQuery] = useState("")
  const [totalTime, setTotalTime] = useState<TotalTimeRange | null>(null)
  const { data, isPending, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useInfiniteQuery(groupRecipesQuery(groupId, totalTime))
  const [removing, setRemoving] = useState<SharedRecipe | null>(null)
  const remove = useMutation({
    mutationFn: (recipeId: string) => api.groups.removeRecipe({ params: { groupId, recipeId } }),
    onSuccess: async () => {
      setRemoving(null)
      await queryClient.invalidateQueries({ queryKey: ["groups", "recipes", groupId] })
      void queryClient.invalidateQueries({ queryKey: ["recipes"] })
    },
  })
  const recipes = data?.pages.flatMap((page) => page.recipes)

  return (
    <Section id="group-recipes-heading" title="Recipes">
      <RecipeSearchToolbar
        query={query}
        onQueryChange={setQuery}
        totalTime={totalTime}
        onTotalTimeChange={setTotalTime}
        groupId={groupId}
      />
      {query !== "" ? (
        <SearchResultsView
          query={query}
          groupId={groupId}
          totalTime={totalTime}
          onClear={() => setQuery("")}
        />
      ) : (
        <>
          {isPending ? <p className="text-muted-foreground">Opening the recipes...</p> : null}
          {isError ? (
            <EmptyState technique="wait" title="The recipes didn't load.">
              Please try again in a moment.
            </EmptyState>
          ) : null}
          {recipes?.length === 0 ? (
            totalTime === null ? (
              <EmptyState technique="bowl" title="Nothing shared here yet.">
                When you publish a recipe, choose this group under "Who can see it?".
              </EmptyState>
            ) : (
              <EmptyState technique="bowl" title="No group recipes in this time.">
                Tap the selected chip again to see all recipes shared here.
              </EmptyState>
            )
          ) : null}
          {recipes === undefined || recipes.length === 0 ? null : (
            <ul aria-label="Shared recipes" className="flex flex-col gap-2">
              {recipes.map((shared) => (
                <li key={shared.recipe.id}>
                  <RecipeRow
                    shared={shared}
                    isAdmin={isAdmin}
                    onRemove={() => setRemoving(shared)}
                  />
                </li>
              ))}
            </ul>
          )}
          {hasNextPage ? (
            <Button
              variant="outline"
              size="lg"
              className="h-10 self-center px-5"
              onClick={() => (isFetchingNextPage ? undefined : void fetchNextPage())}
            >
              Show more
            </Button>
          ) : null}
        </>
      )}
      <Confirm
        open={removing !== null}
        title="Remove from the group?"
        confirmLabel="Remove"
        destructive
        busy={remove.isPending}
        onConfirm={() => (removing === null ? undefined : remove.mutate(removing.recipe.id))}
        onClose={() => setRemoving(null)}
      >
        <p className="text-muted-foreground">
          {removing?.recipe.title} stays with {removing?.author.displayName}. It just won't show
          here any more.
        </p>
      </Confirm>
    </Section>
  )
}

/** The member list. The Group Admin can hand over the role or remove a member. */
const Members = ({
  group,
  me,
  isAdmin,
  onChanged,
}: {
  readonly group: GroupDetail
  readonly me: string
  readonly isAdmin: boolean
  readonly onChanged: () => Promise<void>
}) => {
  const [removing, setRemoving] = useState<Member | null>(null)
  const [handingOver, setHandingOver] = useState<Member | null>(null)
  const [resetInvite, setResetInvite] = useState(true)
  const remove = useMutation({
    mutationFn: (member: Member) =>
      api.groups.removeMember({
        params: { groupId: group.id, memberId: member.id },
        payload: { resetInvite },
      }),
    onSuccess: async () => {
      setRemoving(null)
      await onChanged()
    },
  })
  const makeAdmin = useMutation({
    mutationFn: (member: Member) =>
      api.groups.makeAdmin({ params: { groupId: group.id, memberId: member.id } }),
    onSuccess: async () => {
      setHandingOver(null)
      await onChanged()
    },
  })

  return (
    <Section id="members-heading" title={`Members (${group.members.length})`}>
      <ul aria-label="Members" className="flex flex-col divide-y rounded-2xl border bg-card px-4">
        {group.members.map(({ member }) => (
          <li key={member.id} className="flex items-center gap-3 py-3">
            <MemberAvatar member={member} />
            <span className="flex flex-1 items-center gap-2">
              <MemberLink memberId={member.id}>{member.displayName}</MemberLink>
              {member.id === group.adminId ? <Badge variant="secondary">Group Admin</Badge> : null}
            </span>
            {isAdmin && member.id !== me ? (
              <span className="flex gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Make ${member.displayName} admin`}
                  onClick={() => setHandingOver(member)}
                >
                  Make admin
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove ${member.displayName}`}
                  onClick={() => {
                    setResetInvite(true)
                    setRemoving(member)
                  }}
                >
                  Remove
                </Button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      <Confirm
        open={removing !== null}
        title={`Remove ${removing?.displayName ?? ""}?`}
        confirmLabel="Remove"
        destructive
        busy={remove.isPending}
        onConfirm={() => (removing === null ? undefined : remove.mutate(removing))}
        onClose={() => setRemoving(null)}
      >
        <p className="text-muted-foreground">Their recipes leave the group with them.</p>
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            checked={resetInvite}
            onChange={(event) => setResetInvite(event.currentTarget.checked)}
            className="size-5 accent-primary"
          />
          Also reset the invite link
        </label>
      </Confirm>
      <Confirm
        open={handingOver !== null}
        title={`Make ${handingOver?.displayName ?? ""} admin?`}
        confirmLabel="Make admin"
        busy={makeAdmin.isPending}
        onConfirm={() => (handingOver === null ? undefined : makeAdmin.mutate(handingOver))}
        onClose={() => setHandingOver(null)}
      >
        <p className="text-muted-foreground">
          They'll look after the group, and you'll become a plain member.
        </p>
      </Confirm>
    </Section>
  )
}

/** Leaving, for everyone; editing and deleting, for the Group Admin. */
const GroupActions = ({
  group,
  isAdmin,
  onChanged,
}: {
  readonly group: GroupDetail
  readonly isAdmin: boolean
  readonly onChanged: (group: GroupDetail) => void
}) => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState<"edit" | "leave" | "delete" | null>(null)
  const [typedName, setTypedName] = useState("")
  const gone = async () => {
    setOpen(null)
    await queryClient.invalidateQueries({ queryKey: ["groups"] })
    void queryClient.invalidateQueries({ queryKey: ["recipes"] })
    void navigate({ to: "/groups" })
  }
  const edit = useMutation({
    mutationFn: (fields: { name: string; description: string }) =>
      api.groups.update({ params: { groupId: group.id }, payload: fields }),
    onSuccess: (updated) => {
      onChanged(updated)
      setOpen(null)
    },
  })
  const leave = useMutation({
    mutationFn: () => api.groups.leave({ params: { groupId: group.id } }),
    onSuccess: gone,
  })
  const remove = useMutation({
    mutationFn: () =>
      api.groups.delete({ params: { groupId: group.id }, payload: { name: typedName } }),
    onSuccess: gone,
  })
  const alone = group.members.length === 1

  return (
    <div className="flex flex-wrap gap-2 border-t pt-5">
      {isAdmin ? (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-10 px-4"
          onClick={() => setOpen("edit")}
        >
          Edit details
        </Button>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-10 px-4"
        onClick={() => setOpen("leave")}
      >
        Leave group
      </Button>
      {isAdmin ? (
        <Button
          type="button"
          variant="destructive"
          size="lg"
          className="h-10 px-4"
          onClick={() => {
            setTypedName("")
            setOpen("delete")
          }}
        >
          Delete group
        </Button>
      ) : null}

      <Sheet open={open === "edit"} onOpenChange={(next) => (next ? undefined : setOpen(null))}>
        <SheetContent side="bottom" className="mx-auto max-w-xl rounded-t-3xl p-5">
          <SheetTitle className="font-serif text-2xl">Edit group</SheetTitle>
          <GroupForm
            initial={{ name: group.name, description: group.description }}
            submitLabel="Save"
            busy={edit.isPending}
            failed={edit.isError}
            onSubmit={(fields) => edit.mutate(fields)}
          />
        </SheetContent>
      </Sheet>
      <Confirm
        open={open === "leave"}
        title={`Leave ${group.name}?`}
        confirmLabel="Leave"
        destructive
        busy={leave.isPending}
        onConfirm={() => leave.mutate()}
        onClose={() => setOpen(null)}
      >
        <p className="text-muted-foreground">
          {alone
            ? "You're the last member, so the group will be deleted."
            : "Your recipes leave the group with you."}
          {isAdmin && !alone ? " The longest-standing member becomes Group Admin." : ""}
        </p>
      </Confirm>
      <Confirm
        open={open === "delete"}
        title={`Delete ${group.name}?`}
        confirmLabel="Delete group"
        destructive
        busy={remove.isPending}
        disabled={typedName.trim() !== group.name}
        onConfirm={() => remove.mutate()}
        onClose={() => setOpen(null)}
      >
        <p className="text-muted-foreground">
          Everyone leaves the group. Recipes shared only here become private to their owners.
        </p>
        <div className="flex flex-col gap-2">
          <Label htmlFor="confirm-group-name">Type the group's name to confirm</Label>
          <Input
            id="confirm-group-name"
            value={typedName}
            autoComplete="off"
            onChange={(event) => setTypedName(event.currentTarget.value)}
            className="h-10"
          />
        </div>
      </Confirm>
    </div>
  )
}

/** A Group Page: details, invite link, shared Recipes and members. Never indexed. */
const GroupPage = () => {
  const { groupId } = Route.useParams()
  const queryClient = useQueryClient()
  const { data: me } = useQuery(meQuery)
  const { data: group, error, isPending } = useQuery(groupQuery(groupId))

  if (isPending) return <p className="text-muted-foreground">Opening the group...</p>
  if (group === undefined || me === undefined) {
    return isNotFound(error) ? (
      <EmptyState technique="wait" title="This group isn't available">
        You may have left it, or it may have been deleted.
      </EmptyState>
    ) : (
      <EmptyState technique="wait" title="This group didn't load">
        Please try again in a moment.
      </EmptyState>
    )
  }

  const isAdmin = group.adminId === me.id
  const show = (updated: GroupDetail) => {
    queryClient.setQueryData(groupQuery(groupId).queryKey, updated)
    void queryClient.invalidateQueries({ queryKey: ["groups", "mine"] })
  }
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["groups"] })
  }

  return (
    <>
      <header className="flex flex-col gap-2">
        <PageTitle>{group.name}</PageTitle>
        {group.description === "" ? null : (
          <p className="text-lg text-muted-foreground">{group.description}</p>
        )}
      </header>
      <GroupRecipes groupId={group.id} isAdmin={isAdmin} />
      <Members group={group} me={me.id} isAdmin={isAdmin} onChanged={refresh} />
      <InviteLink group={group} isAdmin={isAdmin} onChanged={show} />
      <GroupActions group={group} isAdmin={isAdmin} onChanged={show} />
    </>
  )
}

export const Route = createFileRoute("/_app/groups_/$groupId")({
  head: () => ({ meta: [{ title: "Group - Recipe Dock" }] }),
  component: GroupPage,
})
