import { yieldLimits } from "@recipe-dock/domain/recipe-limits"
import { MinusIcon, PlusIcon } from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useCallback, useEffect, useRef } from "react"

import type { RecipeContent } from "../lib/api.ts"
import { yieldText } from "../lib/recipe-text.ts"

type Yield = NonNullable<RecipeContent["yield"]>

/**
 * Neutral Yield stepper pill ("- 4 sandwiches +", 1-99, tap or hold) with a
 * quiet "Reset to N" link beside it while scaled.
 */
export const YieldStepper = ({
  baseYield,
  scaledCount,
  onChange,
  className,
}: {
  readonly baseYield: Yield
  readonly scaledCount: number | null
  readonly onChange: (next: number | null) => void
  readonly className?: string
}) => {
  const current = scaledCount ?? baseYield.count
  const isScaled = current !== baseYield.count

  const currentRef = useRef(current)
  useEffect(() => {
    currentRef.current = current
  }, [current])
  const holdTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)
  const holdInterval = useRef<ReturnType<typeof setInterval> | null>(null)
  const didHold = useRef(false)

  const clearHold = useCallback(() => {
    if (holdTimeout.current !== null) {
      clearTimeout(holdTimeout.current)
      holdTimeout.current = null
    }
    if (holdInterval.current !== null) {
      clearInterval(holdInterval.current)
      holdInterval.current = null
    }
  }, [])

  useEffect(() => clearHold, [clearHold])

  const stepBy = useCallback(
    (delta: -1 | 1) => {
      const next = Math.max(yieldLimits.min, Math.min(yieldLimits.max, currentRef.current + delta))
      if (next === currentRef.current) return
      currentRef.current = next
      onChange(next === baseYield.count ? null : next)
    },
    [baseYield.count, onChange],
  )

  const startHold = (delta: -1 | 1) => {
    clearHold()
    didHold.current = false
    holdTimeout.current = setTimeout(() => {
      didHold.current = true
      stepBy(delta)
      holdInterval.current = setInterval(() => stepBy(delta), 95)
    }, 420)
  }

  const handleClick = (delta: -1 | 1) => {
    if (didHold.current) {
      didHold.current = false
      return
    }
    stepBy(delta)
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-3", className)}>
      <fieldset
        aria-label="Yield"
        className="inline-flex items-center gap-1 rounded-full border border-border bg-card/85 p-0.5 text-sm text-foreground"
      >
        <button
          type="button"
          aria-label="Decrease yield"
          disabled={current <= yieldLimits.min}
          onPointerDown={() => startHold(-1)}
          onPointerUp={clearHold}
          onPointerLeave={clearHold}
          onPointerCancel={clearHold}
          onClick={() => handleClick(-1)}
          className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-35 disabled:hover:bg-transparent"
        >
          <MinusIcon className="size-3.5" aria-hidden="true" />
        </button>
        <span
          data-testid="yield-stepper-value"
          aria-live="polite"
          className="min-w-20 px-1.5 text-center font-medium tabular-nums"
        >
          {yieldText({ count: current, noun: baseYield.noun })}
        </span>
        <button
          type="button"
          aria-label="Increase yield"
          disabled={current >= yieldLimits.max}
          onPointerDown={() => startHold(1)}
          onPointerUp={clearHold}
          onPointerLeave={clearHold}
          onPointerCancel={clearHold}
          onClick={() => handleClick(1)}
          className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-35 disabled:hover:bg-transparent"
        >
          <PlusIcon className="size-3.5" aria-hidden="true" />
        </button>
      </fieldset>

      {isScaled ? (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="text-xs text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Reset to {baseYield.count}
        </button>
      ) : null}
    </div>
  )
}
