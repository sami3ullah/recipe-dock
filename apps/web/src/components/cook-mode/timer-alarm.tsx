import { formatDuration } from "@recipe-dock/domain/step-timers"
import { Button } from "@recipe-dock/ui/components/button"
import { BellIcon, EyeIcon } from "@recipe-dock/ui/components/icons"
import { useEffect } from "react"

import { startAlarmLoop } from "../../lib/timer-audio.ts"
import { type ActiveTimer, addTimerMinutes, dismissTimer } from "../../lib/timer-state.ts"

const agoText = (finishedAt: number, nowMs: number): string | null => {
  const mins = Math.floor((nowMs - finishedAt) / 60_000)
  if (mins < 1) return null
  return `${mins} min ago`
}

/**
 * Full-screen overlay shown when a Timer reaches its end:
 * - Range Timers at the low end ask "Is it done yet?" with +1 min, +5 min and "Yes, it's done".
 * - Finished Timers show "Step N timer is done" (or "finished N min ago" after screen lock)
 *   with +1 min, +5 min and Dismiss.
 */
export const TimerAlarmOverlay = ({
  timer,
  nowMs,
  theme,
}: {
  readonly timer: ActiveTimer | undefined
  readonly nowMs: number
  readonly theme?: "dark" | "light"
}) => {
  const timerId = timer?.id
  const finishedAt = timer?.finishedAt ?? null

  useEffect(() => {
    if (timerId === undefined) return undefined
    // If the Timer finished while the screen was locked (>= 60s ago), don't start
    // a belated alarm loop; otherwise play the marimba phrase + Android vibration.
    if (finishedAt !== null && Date.now() - finishedAt >= 60_000) return undefined
    return startAlarmLoop()
  }, [finishedAt, timerId])

  if (timer === undefined) return null

  const isCheck = timer.status === "checking" && timer.highSeconds !== null
  const lateAgo = timer.finishedAt === null ? null : agoText(timer.finishedAt, nowMs)

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="timer-alarm-heading"
      data-color-scheme={theme}
      data-testid="timer-alarm-overlay"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background/97 px-6 py-10 text-center text-foreground backdrop-blur-sm"
    >
      <div className="flex w-full max-w-md flex-col items-center gap-5">
        <div
          aria-hidden="true"
          className="flex size-16 items-center justify-center rounded-full bg-primary/15 text-primary"
        >
          {isCheck ? <EyeIcon className="size-8" /> : <BellIcon className="size-8" />}
        </div>

        {isCheck && timer.highSeconds !== null ? (
          <>
            <p className="text-sm font-semibold tracking-wide text-primary uppercase">
              Step {timer.stepNumber} · {formatDuration(timer.lowSeconds)}{" "}
              {lateAgo === null ? "are up" : `were up ${lateAgo}`}
            </p>
            <h2 id="timer-alarm-heading" className="font-serif text-4xl">
              Is it done yet?
            </h2>
            <p className="text-base font-medium text-foreground/90">
              Have a look. The Recipe allows up to {formatDuration(timer.highSeconds)}.
            </p>
            <p className="text-sm text-muted-foreground">{timer.stepText}</p>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold tracking-wide text-primary uppercase">
              Step {timer.stepNumber} · {timer.extended ? "extra time" : timer.label}
            </p>
            <h2 id="timer-alarm-heading" className="font-serif text-4xl">
              {lateAgo === null
                ? `Step ${timer.stepNumber} timer is done`
                : `Step ${timer.stepNumber} timer finished ${lateAgo}`}
            </h2>
            <p className="text-sm text-muted-foreground">{timer.stepText}</p>
          </>
        )}

        <div className="mt-2 flex w-full flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              onClick={() => addTimerMinutes(timer.id, 1)}
              className="h-12 text-base"
            >
              +1 min
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="lg"
              onClick={() => addTimerMinutes(timer.id, 5)}
              className="h-12 text-base"
            >
              +5 min
            </Button>
          </div>
          <Button
            type="button"
            size="lg"
            onClick={() => dismissTimer(timer.id)}
            className="h-12 w-full text-base"
          >
            {isCheck ? "Yes, it's done" : "Dismiss"}
          </Button>
        </div>
      </div>
    </div>
  )
}
