import { Button } from "@recipe-dock/ui/components/button"
import { HeartIcon, ThumbsUpIcon } from "@recipe-dock/ui/components/icons"
import { Sheet, SheetContent, SheetTitle } from "@recipe-dock/ui/components/sheet"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { api, type Engagement, engagementQuery, isNotFound, likersQuery } from "../../lib/api.ts"
import { OFFLINE_WRITE_MESSAGE, useOnline } from "../../lib/online.ts"
import { queryKeys } from "../../lib/query-keys.ts"
import { MemberLink } from "../member-link.tsx"
import { showToast } from "../undo-toast.tsx"

const likesText = (count: number) => (count === 1 ? "1 like" : `${count} likes`)

/** Who liked the owner's Recipe, most recent first. Only the owner can open it. */
const Likers = ({
  recipeId,
  open,
  onClose,
}: {
  readonly recipeId: string
  readonly open: boolean
  readonly onClose: () => void
}) => {
  const { data } = useQuery({ ...likersQuery(recipeId), enabled: open })
  return (
    <Sheet open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <SheetContent side="bottom" className="mx-auto max-w-xl rounded-t-3xl p-5">
        <SheetTitle className="font-serif text-2xl">Liked by</SheetTitle>
        {data === undefined ? (
          <p className="text-muted-foreground">Opening...</p>
        ) : (
          <ul className="flex max-h-[60dvh] flex-col gap-2 overflow-y-auto overscroll-contain">
            {data.map((member) => (
              <li key={member.id}>
                <MemberLink memberId={member.id}>{member.displayName}</MemberLink>
              </li>
            ))}
          </ul>
        )}
      </SheetContent>
    </Sheet>
  )
}

/**
 * Like and Favorite for a Published Recipe. Everyone who can see it sees the
 * Like count; only the owner sees who liked it, and can't Like their own.
 * The Favorite is private and the owner may Favorite their own.
 */
export const EngagementBar = ({
  recipeId,
  isOwner,
}: {
  readonly recipeId: string
  readonly isOwner: boolean
}) => {
  const queryClient = useQueryClient()
  const online = useOnline()
  const { data } = useQuery(engagementQuery(recipeId))
  const [showLikers, setShowLikers] = useState(false)

  const toggle = useMutation({
    mutationFn: (change: "like" | "unlike" | "favorite" | "unfavorite") =>
      api.engagement[change]({ params: { recipeId } }),
    onSuccess: (next: Engagement) => {
      queryClient.setQueryData(engagementQuery(recipeId).queryKey, next)
      void queryClient.invalidateQueries({ queryKey: queryKeys.recipes.favorites() })
    },
    onError: (error) => {
      // The Recipe went out of sight: let the Overview say so.
      if (isNotFound(error)) void queryClient.invalidateQueries({ queryKey: queryKeys.recipes.all })
    },
  })

  if (data === undefined) return null
  const busy = toggle.isPending

  return (
    <div className="flex flex-wrap items-center gap-2">
      {isOwner ? (
        data.likeCount === 0 ? null : (
          <Button
            variant="ghost"
            className="h-9 gap-1.5 rounded-full px-3 text-muted-foreground hover:text-foreground"
            onClick={() => setShowLikers(true)}
          >
            <ThumbsUpIcon className="size-4" aria-hidden="true" />
            {likesText(data.likeCount)}
          </Button>
        )
      ) : (
        <Button
          variant="outline"
          className={cn(
            "h-9 gap-1.5 rounded-full px-3.5",
            data.liked && "border-primary text-primary",
            !online && "opacity-50",
          )}
          aria-pressed={data.liked}
          aria-disabled={!online || undefined}
          disabled={busy}
          onClick={() => {
            if (!online) {
              showToast(OFFLINE_WRITE_MESSAGE)
              return
            }
            toggle.mutate(data.liked ? "unlike" : "like")
          }}
        >
          <ThumbsUpIcon className={cn("size-4", data.liked && "fill-current")} aria-hidden="true" />
          Like
          <span className="tabular-nums">{data.likeCount}</span>
        </Button>
      )}
      <Button
        variant="outline"
        className={cn(
          "h-9 gap-1.5 rounded-full px-3.5",
          data.favorited && "border-primary text-primary",
          !online && "opacity-50",
        )}
        aria-pressed={data.favorited}
        aria-disabled={!online || undefined}
        disabled={busy}
        onClick={() => {
          if (!online) {
            showToast(OFFLINE_WRITE_MESSAGE)
            return
          }
          toggle.mutate(data.favorited ? "unfavorite" : "favorite")
        }}
      >
        <HeartIcon className={cn("size-4", data.favorited && "fill-current")} aria-hidden="true" />
        Favorite
      </Button>
      {isOwner ? (
        <Likers recipeId={recipeId} open={showLikers} onClose={() => setShowLikers(false)} />
      ) : null}
    </div>
  )
}
