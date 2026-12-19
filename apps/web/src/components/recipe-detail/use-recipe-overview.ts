import { useQueryClient } from "@tanstack/react-query"
import { useNavigate, useRouter } from "@tanstack/react-router"
import { type MouseEvent, useCallback, useEffect, useMemo } from "react"

import { editorContentOf, type RecipeDetail } from "../../lib/api.ts"
import { setCookRevealOrigin, setCookStep, useCookRecipeState } from "../../lib/cook-state.ts"
import { recordInstallOverviewOpened } from "../../lib/install-prompt.ts"
import { recordRecipeOpened } from "../../lib/offline-cache.ts"
import { scaledForLine, type YieldScale } from "../../lib/recipe-text.ts"
import { remainingMsOf, useActiveTimers, useTimerClock } from "../../lib/timer-state.ts"

const isInteractiveTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  return (
    target.closest("input, textarea, select, button, a, [role='dialog'], [role='checkbox']") !==
    null
  )
}

/**
 * Coordinates Recipe Overview state: yield scaling, ticked ingredients, active
 * timers, offline cache/route preloading, and Cook Mode launch (pointer + Enter).
 */
export const useRecipeOverview = ({
  recipeId,
  data,
  online,
}: {
  readonly recipeId: string
  readonly data: RecipeDetail | undefined
  readonly online: boolean
}) => {
  const navigate = useNavigate()
  const router = useRouter()
  const queryClient = useQueryClient()
  const cookState = useCookRecipeState(recipeId)

  const baseYield = data?.recipe.yield ?? null
  const scale: YieldScale | null =
    baseYield !== null &&
    cookState.scaledYield !== null &&
    cookState.scaledYield !== baseYield.count
      ? { base: baseYield.count, scaled: cookState.scaledYield }
      : null
  const scaledLine =
    baseYield !== null && scale !== null ? scaledForLine(baseYield, scale.scaled) : null

  const activeTimers = useActiveTimers()
  const nowMs = useTimerClock(activeTimers.length > 0)
  const runningOrPaused = useMemo(
    () =>
      activeTimers
        .filter((t) => t.status === "running" || t.status === "paused")
        .toSorted((a, b) => remainingMsOf(a, nowMs) - remainingMsOf(b, nowMs)),
    [activeTimers, nowMs],
  )
  const soonestTimer = runningOrPaused[0]
  const doneTimer = useMemo(
    () => activeTimers.find((t) => t.status === "checking" || t.status === "done"),
    [activeTimers],
  )

  useEffect(() => {
    if (data !== undefined) {
      recordRecipeOpened(queryClient, data)
      recordInstallOverviewOpened()
      if (online) {
        void router.preloadRoute({ to: "/recipes/$recipeId/cook", params: { recipeId } })
      }
    }
  }, [data, online, queryClient, recipeId, router])

  const tickedSet = useMemo(() => new Set(cookState.ticked), [cookState.ticked])
  const stepsCount = data === undefined ? 0 : editorContentOf(data.recipe).steps.length
  const canCook = stepsCount > 0
  const resumeStep = cookState.step > 0 && cookState.step <= stepsCount ? cookState.step : 0

  const startCookMode = useCallback(
    (event?: MouseEvent<HTMLElement>, restart = false) => {
      if (!canCook) return
      if (restart) setCookStep(recipeId, 0)
      if (event !== undefined && event.detail > 0) {
        setCookRevealOrigin({ x: event.clientX, y: event.clientY })
      } else {
        setCookRevealOrigin(null)
      }
      void navigate({ to: "/recipes/$recipeId/cook", params: { recipeId } })
    },
    [canCook, navigate, recipeId],
  )

  useEffect(() => {
    if (!canCook) return undefined
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== "Enter" ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey
      ) {
        return
      }
      if (isInteractiveTarget(event.target)) return
      if (document.querySelector("[role='dialog']") !== null) return
      event.preventDefault()
      startCookMode(undefined, false)
    }
    // oxlint-disable-next-line recipe-dock/no-global-key-listener -- Recipe overview listens for Enter anywhere on the page to start Cook Mode.
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [canCook, startCookMode])

  return {
    cookState,
    scale,
    scaledLine,
    tickedSet,
    stepsCount,
    canCook,
    resumeStep,
    startCookMode,
    activeTimers,
    nowMs,
    soonestTimer,
    extraTimerCount: Math.max(0, runningOrPaused.length - 1),
    doneTimer,
  }
}
