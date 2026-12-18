import { formatCountdown } from "@recipe-dock/domain/step-timers"
import { Button, buttonVariants } from "@recipe-dock/ui/components/button"
import {
  ChevronDownIcon,
  FlagIcon,
  Link2Icon,
  PenLineIcon,
  PlayIcon,
  RotateCcwIcon,
} from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"
import { Link } from "@tanstack/react-router"
import type { MouseEvent } from "react"

import type { Recipe } from "../../lib/api.ts"
import { OFFLINE_WRITE_MESSAGE, useOnline } from "../../lib/online.ts"
import { remainingMsOf, type ActiveTimer } from "../../lib/timer-state.ts"
import { showToast } from "../undo-toast.tsx"

/** Active timer pill displayed on Recipe Overview while timers are running or paused. */
export const OverviewTimerPill = ({
  timer,
  extraCount,
  nowMs,
  onOpen,
}: {
  readonly timer: ActiveTimer
  readonly extraCount: number
  readonly nowMs: number
  readonly onOpen: () => void
}) => (
  <button
    type="button"
    data-testid="overview-timer-pill"
    onClick={onOpen}
    className="flex items-center gap-2 self-start rounded-full bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground shadow-xs transition-[transform,opacity] duration-[140ms] ease-[cubic-bezier(0.23,1,0.32,1)] hover:opacity-95 focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
  >
    <span
      aria-hidden="true"
      className={cn(
        "size-2 rounded-full bg-primary-foreground",
        timer.status === "running" && "animate-pulse",
      )}
    />
    <span>Step {timer.stepNumber} ·</span>
    <span className="tabular-nums">{formatCountdown(remainingMsOf(timer, nowMs))}</span>
    {extraCount > 0 ? (
      <span className="rounded-full bg-primary-foreground/20 px-1.5 py-0.5 text-xs leading-none tabular-nums">
        +{extraCount}
      </span>
    ) : null}
    <ChevronDownIcon className="size-3.5 opacity-85" aria-hidden="true" />
  </button>
)

/** Primary cook actions (desktop/tablet) plus Edit, Copy share link, and Report. */
export const RecipeActionRow = ({
  recipe,
  isOwner,
  canCook,
  resumeStep,
  showCookActions,
  copiedLink,
  onCopyShareLink,
  onStartCookMode,
  onReport,
}: {
  readonly recipe: Recipe
  readonly isOwner: boolean
  readonly canCook: boolean
  readonly resumeStep: number
  readonly showCookActions: boolean
  readonly copiedLink: boolean
  readonly onCopyShareLink: () => void
  readonly onStartCookMode: (event: MouseEvent<HTMLElement>, restart?: boolean) => void
  readonly onReport: () => void
}) => {
  const online = useOnline()
  const editLabel = recipe.state === "draft" ? "Carry on writing" : "Edit"
  const canReport =
    !isOwner &&
    recipe.state === "published" &&
    recipe.visibility === "public" &&
    recipe.moderatorHiddenAt === null

  return (
    <div className="flex flex-wrap items-center gap-2">
      {showCookActions && canCook ? (
        <>
          <Button
            type="button"
            size="lg"
            onClick={(e) => onStartCookMode(e, false)}
            className="h-10 gap-2 rounded-full px-5"
          >
            <PlayIcon className="size-4 fill-current" aria-hidden="true" />
            {resumeStep > 0 ? `Carry on from Step ${resumeStep}` : "Start cooking"}
          </Button>
          {resumeStep > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={(e) => onStartCookMode(e, true)}
              className="h-10 gap-1.5 rounded-full px-4"
            >
              <RotateCcwIcon className="size-4" aria-hidden="true" />
              Start over
            </Button>
          ) : null}
        </>
      ) : null}
      {isOwner ? (
        online ? (
          <Link
            to="/recipes/$recipeId/edit"
            params={{ recipeId: recipe.id }}
            search={{ screen: recipe.state === "draft" ? "review" : "name" }}
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "h-10 gap-2 rounded-full px-4",
            )}
          >
            <PenLineIcon className="size-4" aria-hidden="true" />
            {editLabel}
          </Link>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="lg"
            aria-disabled="true"
            className="h-10 gap-2 rounded-full px-4 opacity-50"
            onClick={() => showToast(OFFLINE_WRITE_MESSAGE)}
          >
            <PenLineIcon className="size-4" aria-hidden="true" />
            {editLabel}
          </Button>
        )
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-10 gap-2 rounded-full px-4"
        onClick={onCopyShareLink}
      >
        <Link2Icon className="size-4" aria-hidden="true" />
        {copiedLink ? "Link copied" : "Copy share link"}
      </Button>
      {canReport ? (
        <Button
          type="button"
          variant="ghost"
          size="lg"
          aria-disabled={!online || undefined}
          className={cn(
            "h-10 gap-2 rounded-full px-3 text-muted-foreground",
            !online && "opacity-50",
          )}
          onClick={() => (online ? onReport() : showToast(OFFLINE_WRITE_MESSAGE))}
        >
          <FlagIcon className="size-4" aria-hidden="true" />
          Report
        </Button>
      ) : null}
    </div>
  )
}
