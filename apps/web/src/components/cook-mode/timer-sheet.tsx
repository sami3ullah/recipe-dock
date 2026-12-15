import { type DetectedTimer, formatCountdown } from "@recipe-dock/domain/step-timers"
import { Button } from "@recipe-dock/ui/components/button"
import { PauseIcon, PlayIcon } from "@recipe-dock/ui/components/icons"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@recipe-dock/ui/components/sheet"
import { cn } from "@recipe-dock/ui/lib/utils"

import {
  type ActiveTimer,
  addTimerMinutes,
  pauseTimer,
  remainingMsOf,
  resumeTimer,
  stopTimer,
} from "../../lib/timer-state.ts"

const CountdownRing = ({
  remainingMs,
  durationSeconds,
  compact,
  paused,
}: {
  readonly remainingMs: number
  readonly durationSeconds: number
  readonly compact: boolean
  readonly paused: boolean
}) => {
  const size = compact ? 76 : 168
  const stroke = compact ? 4.5 : 6
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const totalMs = Math.max(1000, durationSeconds * 1000)
  const ratio = Math.max(0, Math.min(1, remainingMs / totalMs))
  const offset = circumference * (1 - ratio)

  return (
    <div
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden="true"
        className="-rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="text-border"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={cn(
            "transition-[stroke-dashoffset] duration-250 motion-reduce:transition-none",
            paused ? "text-muted-foreground" : "text-primary",
          )}
        />
      </svg>
      <span
        data-testid="timer-sheet-countdown"
        className={cn(
          "absolute font-sans font-light tabular-nums",
          compact ? "text-base" : "text-4xl tracking-tight",
          paused && "text-muted-foreground",
        )}
      >
        {formatCountdown(remainingMs)}
      </span>
    </div>
  )
}

const TimerCard = ({
  timer,
  nowMs,
  compact,
}: {
  readonly timer: ActiveTimer
  readonly nowMs: number
  readonly compact: boolean
}) => {
  const remainingMs = remainingMsOf(timer, nowMs)
  const paused = timer.status === "paused"

  return (
    <li
      data-testid={`timer-card-${timer.id}`}
      className={cn(
        "flex flex-col gap-4 rounded-2xl border border-border bg-sunken/60 p-4",
        !compact && "items-center text-center",
      )}
    >
      {compact ? (
        <div className="flex items-center gap-4">
          <CountdownRing
            remainingMs={remainingMs}
            durationSeconds={timer.durationSeconds}
            compact
            paused={paused}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1 text-left">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              STEP {timer.stepNumber} · {timer.label.toUpperCase()}
            </p>
            <p className="line-clamp-2 text-sm text-foreground">{timer.stepText}</p>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              STEP {timer.stepNumber} · {timer.label.toUpperCase()}
            </p>
            <p className="text-sm text-muted-foreground">{timer.stepText}</p>
          </div>
          <CountdownRing
            remainingMs={remainingMs}
            durationSeconds={timer.durationSeconds}
            compact={false}
            paused={paused}
          />
        </>
      )}

      <div className="grid w-full grid-cols-3 gap-2">
        <Button
          type="button"
          variant={paused ? "default" : "secondary"}
          size="sm"
          onClick={() => (paused ? resumeTimer(timer.id) : pauseTimer(timer.id))}
          className="h-10 gap-1.5"
        >
          {paused ? (
            <>
              <PlayIcon className="size-3.5 fill-current" aria-hidden="true" />
              Resume
            </>
          ) : (
            <>
              <PauseIcon className="size-3.5" aria-hidden="true" />
              Pause
            </>
          )}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => addTimerMinutes(timer.id, 1)}
          className="h-10"
        >
          +1 min
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => stopTimer(timer.id)}
          className="h-10 bg-destructive/12 text-destructive hover:bg-destructive/20 hover:text-destructive"
        >
          Stop timer
        </Button>
      </div>
    </li>
  )
}

const EMPTY_STEP_TIMERS: ReadonlyArray<DetectedTimer> = []

/**
 * Timers bottom sheet: shows active Timers with ring countdowns and
 * Pause/+1 min/Stop timer controls, plus unstarted Timers on the current Step
 * when a Step has several durations to pick from.
 */
export const TimerSheet = ({
  open,
  onOpenChange,
  timers,
  nowMs,
  stepNumber = 0,
  unstartedStepTimers = EMPTY_STEP_TIMERS,
  onStartStepTimer,
  limitMessage = null,
  theme,
}: {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly timers: ReadonlyArray<ActiveTimer>
  readonly nowMs: number
  readonly stepNumber?: number
  readonly unstartedStepTimers?: ReadonlyArray<DetectedTimer>
  readonly onStartStepTimer?: (timer: DetectedTimer) => void
  readonly limitMessage?: string | null
  readonly theme?: "dark" | "light"
}) => {
  const activeTimers = timers.filter((t) => t.status === "running" || t.status === "paused")
  const compact = activeTimers.length > 1
  const showHeading =
    activeTimers.length > 1 || (activeTimers.length === 0 && unstartedStepTimers.length > 0)
  const headingText =
    activeTimers.length > 1
      ? `${activeTimers.length} timers`
      : unstartedStepTimers.length > 0
        ? `Step ${stepNumber} timers`
        : "Timer"

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        data-color-scheme={theme}
        className="mx-auto max-h-[85dvh] max-w-xl overflow-y-auto rounded-t-3xl bg-card text-card-foreground"
      >
        <SheetHeader className={showHeading ? undefined : "sr-only"}>
          <SheetTitle className="font-serif text-2xl">{headingText}</SheetTitle>
        </SheetHeader>

        <div className="flex flex-col gap-4 px-4 pb-2">
          {unstartedStepTimers.length > 0 && onStartStepTimer !== undefined ? (
            <div className="flex flex-col gap-2">
              {activeTimers.length > 0 ? (
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  On Step {stepNumber}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {unstartedStepTimers.map((t) => (
                  <Button
                    key={t.index}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onStartStepTimer(t)}
                    className="h-10 gap-1.5 rounded-full border-primary/35 bg-primary/12 px-4 text-primary hover:bg-primary/20"
                  >
                    <PlayIcon className="size-3.5 fill-current" aria-hidden="true" />
                    Start {t.label}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}

          {limitMessage !== null ? (
            <p role="alert" className="text-sm font-medium text-warning">
              {limitMessage}
            </p>
          ) : null}

          {activeTimers.length > 0 ? (
            <ul aria-label="Running timers" className="flex flex-col gap-3">
              {activeTimers.map((timer) => (
                <TimerCard key={timer.id} timer={timer} nowMs={nowMs} compact={compact} />
              ))}
            </ul>
          ) : unstartedStepTimers.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No timers running.</p>
          ) : null}
        </div>

        <div className="px-4 pt-2 pb-4">
          <Button
            type="button"
            variant="secondary"
            size="lg"
            onClick={() => onOpenChange(false)}
            className="w-full"
          >
            Back
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
