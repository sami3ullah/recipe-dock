import { Button } from "@recipe-dock/ui/components/button"
import { Drawing } from "@recipe-dock/ui/components/drawing"
import { Logo } from "@recipe-dock/ui/components/logo"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, useNavigate } from "@tanstack/react-router"

import { AppPending } from "../components/app-pending.tsx"
import { api, failureOf, inviteQuery, isNotSignedIn, meQuery } from "../lib/api.ts"
import { queryKeys } from "../lib/query-keys.ts"
import { signedInHead, signedInHeaders } from "../lib/require-member.ts"

const memberCountText = (count: number) => (count === 1 ? "1 member" : `${count} members`)

/**
 * The invite link's join screen: the Group's name, description, Group Admin
 * and member count, then "Join". Anyone holding the link sees it; joining
 * needs Google sign-in first and comes straight back here. Never indexed.
 */
const Join = () => {
  const { inviteToken } = Route.useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const invite = useQuery(inviteQuery(inviteToken))
  const me = useQuery({ ...meQuery, retry: false })
  const join = useMutation({
    mutationFn: () => api.groups.join({ params: { inviteToken } }),
    onSuccess: async (group) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.groups.all })
      void navigate({ to: "/groups/$groupId", params: { groupId: group.id } })
    },
  })
  const limit = failureOf<"groups", "join", "GroupLimitReached">(join.error, "GroupLimitReached")

  const onJoin = () => {
    if (isNotSignedIn(me.error)) {
      void navigate({ to: "/sign-in", search: { redirect: `/join/${inviteToken}` } })
      return
    }
    join.mutate()
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-6 px-6 text-center">
      <Logo />
      <Drawing technique="pot" className="h-28 w-[150px] text-draw" />
      {invite.isPending ? <p className="text-muted-foreground">Opening the invite...</p> : null}
      {invite.isError ? (
        <>
          <h1 className="font-serif text-3xl">This invite link doesn't work any more</h1>
          <p className="text-muted-foreground">
            It may have been reset. Ask someone in the group for a new one.
          </p>
        </>
      ) : null}
      {invite.data === undefined ? null : (
        <>
          <p className="text-muted-foreground">You're invited to join</p>
          <h1 className="font-serif text-3xl">{invite.data.name}</h1>
          {invite.data.description === "" ? null : (
            <p className="text-lg">{invite.data.description}</p>
          )}
          <p className="text-sm text-muted-foreground">
            Group Admin: {invite.data.admin.displayName} ·{" "}
            {memberCountText(invite.data.memberCount)}
          </p>
          {limit === undefined ? null : (
            <p role="alert" className="text-destructive">
              {limit.limit === "members"
                ? "This group is full. It already has 100 members."
                : "You're already in 50 groups. Leave one to join this one."}
            </p>
          )}
          {join.isError && limit === undefined ? (
            <p role="alert" className="text-destructive">
              We couldn't join you just now. Please try again.
            </p>
          ) : null}
          <Button
            type="button"
            size="lg"
            className="h-12 w-full rounded-full text-base"
            disabled={me.isPending || join.isPending}
            onClick={onJoin}
          >
            Join
          </Button>
        </>
      )}
    </main>
  )
}

export const Route = createFileRoute("/join/$inviteToken")({
  ssr: false,
  headers: signedInHeaders,
  head: () => ({
    meta: [...signedInHead().meta, { title: "Join a group - Recipe Dock" }],
  }),
  pendingComponent: AppPending,
  component: Join,
})
