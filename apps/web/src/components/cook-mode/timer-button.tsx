import { type DetectedTimer, formatCountdown } from "@recipe-dock/domain/step-timers"
import { ChevronDownIcon, PlayIcon, TimerIcon } from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"

import { type ActiveTimer, remainingMsOf } from "../../lib/timer-state.ts"

/**
 * The single Cook Mode Timer button floating just below the top bar at the
 * right edge of the Step area (#26).
 */
export const CookTimerButton = ({
  stepTimers,
  stepActiveTimer,
  soonestTimer,
  otherRunningCount,
  completedKeys,
  recipeId,
  stepId,
  nowMs,
  showFirstHint,
  limitMessage,
  onStartSingle,
  onOpenSheet,
}: {
  readonly stepTimers: ReadonlyArray<DetectedTimer>
  readonly stepActiveTimer: ActiveTimer | undefined
  readonly soonestTimer: ActiveTimer | undefined
  readonly otherRunningCount: number
  readonly completedKeys: ReadonlySet<string>
  readonly recipeId: string
  readonly stepId: string | undefined
  readonly nowMs: number
  readonly showFirstHint: boolean
  readonly limitMessage: string | null
  readonly onStartSingle: (timer: DetectedTimer) => void
  readonly onOpenSheet: () => void
}) => {
  const hasButton =
    stepActiveTimer !== undefined || stepTimers.length > 0 || soonestTimer !== undefined

  if (!hasButton && limitMessage === null) return null

  const firstStepTimer = stepTimers[0]
  const isAgain =
    firstStepTimer !== undefined &&
    stepId !== undefined &&
    completedKeys.has(`${recipeId}:${stepId}:${firstStepTimer.index}`)

  return (
    <div className="pointer-events-none absolute top-3 right-3 z-25 flex max-w-[calc(100%-1.5rem)] flex-col items-end gap-1.5 sm:top-4 sm:right-5">
      {stepActiveTimer !== undefined ? (
        <button
          type="button"
          data-testid="cook-timer-button"
          onClick={onOpenSheet}
          className="pointer-events-auto flex items-center gap-2 rounded-full bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-95 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span
            aria-hidden="true"
            className={cn(
              "size-2 rounded-full bg-primary-foreground",
              stepActiveTimer.status === "running" && "animate-pulse",
            )}
          />
          <span className="tabular-nums">
            {formatCountdown(remainingMsOf(stepActiveTimer, nowMs))}
          </span>
          {otherRunningCount > 0 ? (
            <span className="rounded-full bg-primary-foreground/20 px-1.5 py-0.5 text-xs leading-none tabular-nums">
              +{otherRunningCount}
            </span>
          ) : null}
          <ChevronDownIcon className="size-3.5 opacity-85" aria-hidden="true" />
        </button>
      ) : stepTimers.length > 1 ? (
        <button
          type="button"
          data-testid="cook-timer-button"
          onClick={onOpenSheet}
          className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/15 px-3.5 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/22 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <TimerIcon className="size-4" aria-hidden="true" />
          <span>{stepTimers.length} timers</span>
          {otherRunningCount > 0 ? (
            <span className="rounded-full bg-primary/20 px-1.5 py-0.5 text-xs leading-none tabular-nums">
              +{otherRunningCount}
            </span>
          ) : null}
          <ChevronDownIcon className="size-3.5" aria-hidden="true" />
        </button>
      ) : firstStepTimer !== undefined ? (
        <button
          type="button"
          data-testid="cook-timer-button"
          onClick={() => onStartSingle(firstStepTimer)}
          className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/15 px-3.5 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/22 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <PlayIcon className="size-3.5 fill-current" aria-hidden="true" />
          <span>{isAgain ? `Again ${firstStepTimer.label}` : `Start ${firstStepTimer.label}`}</span>
        </button>
      ) : soonestTimer !== undefined ? (
        <button
          type="button"
          data-testid="cook-timer-button"
          onClick={onOpenSheet}
          className="pointer-events-auto flex items-center gap-2 rounded-full bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-95 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span
            aria-hidden="true"
            className={cn(
              "size-2 rounded-full bg-primary-foreground",
              soonestTimer.status === "running" && "animate-pulse",
            )}
          />
          <span className="hidden sm:inline">Step {soonestTimer.stepNumber} ·</span>
          <span className="tabular-nums">
            {formatCountdown(remainingMsOf(soonestTimer, nowMs))}
          </span>
          {otherRunningCount > 0 ? (
            <span className="rounded-full bg-primary-foreground/20 px-1.5 py-0.5 text-xs leading-none tabular-nums">
              +{otherRunningCount}
            </span>
          ) : null}
          <ChevronDownIcon className="size-3.5 opacity-85" aria-hidden="true" />
        </button>
      ) : null}

      {showFirstHint ? (
        <p
          data-testid="first-timer-hint"
          className="pointer-events-auto max-w-xs rounded-xl border border-border bg-card/95 px-3 py-1.5 text-right text-xs text-muted-foreground shadow-xs"
        >
          Keep Recipe Dock open - the screen stays on and the timer will ring.
        </p>
      ) : null}

      {limitMessage !== null ? (
        <p
          role="alert"
          className="pointer-events-auto rounded-xl border border-warning/30 bg-warning-soft px-3 py-1.5 text-right text-xs font-medium text-warning shadow-xs"
        >
          {limitMessage}
        </p>
      ) : null}
    </div>
  )
}
