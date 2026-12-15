/**
 * Device-only Cook Mode Timers, stored as absolute end times in localStorage
 * so they survive Step changes, leaving Cook Mode, offline and reload, and are
 * wiped on sign-out by `wipeDeviceData()`.
 */
import { useEffect, useState, useSyncExternalStore } from "react"

export const MAX_CONCURRENT_TIMERS = 5

export type TimerStatus = "running" | "paused" | "checking" | "done"

export interface ActiveTimer {
  /** Stable key: `${recipeId}:${stepId}:${timerIndex}`. */
  readonly id: string
  readonly recipeId: string
  readonly recipeTitle: string
  readonly stepId: string
  readonly stepNumber: number
  readonly stepText: string
  readonly timerIndex: number
  readonly label: string
  readonly lowSeconds: number
  readonly highSeconds: number | null
  /** Target duration in seconds for the countdown ring. */
  readonly durationSeconds: number
  readonly status: TimerStatus
  /** Epoch ms when the Timer finishes (meaningful while status === "running"). */
  readonly endAt: number
  /** Remaining ms (meaningful while status === "paused"). */
  readonly remainingMs: number
  /** Epoch ms when the Timer reached 0 (meaningful while checking/done). */
  readonly finishedAt: number | null
  /** True after +1 / +5 min was added to a finished or range-checking Timer. */
  readonly extended: boolean
}

const TIMERS_KEY = "rd-cook-timers"
const DONE_KEYS_KEY = "rd-cook-timers-done"
const HINT_SEEN_KEY = "rd-timer-hint-seen"

const EMPTY_TIMERS: ReadonlyArray<ActiveTimer> = []
const EMPTY_DONE: ReadonlyArray<string> = []

const listeners = new Set<() => void>()
let timersCache: { raw: string | null; value: ReadonlyArray<ActiveTimer> } | null = null
let doneCache: { raw: string | null; value: ReadonlyArray<string> } | null = null

const notify = () => {
  for (const listener of listeners) listener()
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", () => {
    timersCache = null
    doneCache = null
    notify()
  })
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const safeGet = (key: string): string | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(key)
  } catch {
    return null
  }
}

const safeSet = (key: string, value: string): void => {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(key, value)
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

const isValidStatus = (value: unknown): value is TimerStatus =>
  value === "running" || value === "paused" || value === "checking" || value === "done"

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const parseTimer = (item: unknown): ActiveTimer | null => {
  if (!isRecord(item)) return null
  const r = item
  if (
    typeof r.id !== "string" ||
    typeof r.recipeId !== "string" ||
    typeof r.recipeTitle !== "string" ||
    typeof r.stepId !== "string" ||
    typeof r.stepNumber !== "number" ||
    typeof r.stepText !== "string" ||
    typeof r.timerIndex !== "number" ||
    typeof r.label !== "string" ||
    typeof r.lowSeconds !== "number" ||
    (r.highSeconds !== null && typeof r.highSeconds !== "number") ||
    typeof r.durationSeconds !== "number" ||
    !isValidStatus(r.status) ||
    typeof r.endAt !== "number" ||
    typeof r.remainingMs !== "number" ||
    (r.finishedAt !== null && typeof r.finishedAt !== "number") ||
    typeof r.extended !== "boolean"
  ) {
    return null
  }
  return {
    id: r.id,
    recipeId: r.recipeId,
    recipeTitle: r.recipeTitle,
    stepId: r.stepId,
    stepNumber: r.stepNumber,
    stepText: r.stepText,
    timerIndex: r.timerIndex,
    label: r.label,
    lowSeconds: r.lowSeconds,
    highSeconds: r.highSeconds,
    durationSeconds: r.durationSeconds,
    status: r.status,
    endAt: r.endAt,
    remainingMs: r.remainingMs,
    finishedAt: r.finishedAt,
    extended: r.extended,
  }
}

export const getActiveTimers = (): ReadonlyArray<ActiveTimer> => {
  const raw = safeGet(TIMERS_KEY)
  if (timersCache !== null && timersCache.raw === raw) return timersCache.value
  let value: ReadonlyArray<ActiveTimer> = EMPTY_TIMERS
  if (raw !== null) {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        value = parsed.flatMap((entry) => {
          const t = parseTimer(entry)
          return t === null ? [] : [t]
        })
      }
    } catch {
      value = EMPTY_TIMERS
    }
  }
  timersCache = { raw, value }
  return value
}

const writeTimers = (next: ReadonlyArray<ActiveTimer>): void => {
  const raw = JSON.stringify(next)
  safeSet(TIMERS_KEY, raw)
  timersCache = { raw, value: next }
  notify()
}

export const getCompletedTimerKeys = (): ReadonlyArray<string> => {
  const raw = safeGet(DONE_KEYS_KEY)
  if (doneCache !== null && doneCache.raw === raw) return doneCache.value
  let value: ReadonlyArray<string> = EMPTY_DONE
  if (raw !== null) {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        value = parsed.filter((entry): entry is string => typeof entry === "string")
      }
    } catch {
      value = EMPTY_DONE
    }
  }
  doneCache = { raw, value }
  return value
}

const markCompletedKey = (id: string): void => {
  const current = getCompletedTimerKeys()
  if (current.includes(id)) return
  const next = [...current.slice(-49), id]
  const raw = JSON.stringify(next)
  safeSet(DONE_KEYS_KEY, raw)
  doneCache = { raw, value: next }
}

export const timerKey = (recipeId: string, stepId: string, timerIndex: number): string =>
  `${recipeId}:${stepId}:${timerIndex}`

export const remainingMsOf = (timer: ActiveTimer, nowMs: number): number => {
  if (timer.status === "running") return Math.max(0, timer.endAt - nowMs)
  if (timer.status === "paused") return Math.max(0, timer.remainingMs)
  return 0
}

export interface StartTimerInput {
  readonly recipeId: string
  readonly recipeTitle: string
  readonly stepId: string
  readonly stepNumber: number
  readonly stepText: string
  readonly timerIndex: number
  readonly label: string
  readonly lowSeconds: number
  readonly highSeconds: number | null
}

/**
 * Starts a Timer from a detected Step duration. Enforces at most 5 concurrent
 * Timers and avoids duplicating an already-running Timer for the same chip.
 */
export const startTimer = (
  input: StartTimerInput,
  nowMs: number = Date.now(),
):
  | { readonly ok: true; readonly id: string }
  | { readonly ok: false; readonly reason: "limit" } => {
  const id = timerKey(input.recipeId, input.stepId, input.timerIndex)
  const current = getActiveTimers()
  const existing = current.find((t) => t.id === id)
  if (existing !== undefined) {
    return { ok: true, id }
  }
  if (current.length >= MAX_CONCURRENT_TIMERS) {
    return { ok: false, reason: "limit" }
  }
  const durationMs = input.lowSeconds * 1000
  const next: ActiveTimer = {
    id,
    recipeId: input.recipeId,
    recipeTitle: input.recipeTitle,
    stepId: input.stepId,
    stepNumber: input.stepNumber,
    stepText: input.stepText,
    timerIndex: input.timerIndex,
    label: input.label,
    lowSeconds: input.lowSeconds,
    highSeconds: input.highSeconds,
    durationSeconds: input.lowSeconds,
    status: "running",
    endAt: nowMs + durationMs,
    remainingMs: durationMs,
    finishedAt: null,
    extended: false,
  }
  writeTimers([...current, next])
  return { ok: true, id }
}

export const pauseTimer = (id: string, nowMs: number = Date.now()): void => {
  const next: Array<ActiveTimer> = []
  for (const t of getActiveTimers()) {
    next.push(
      t.id === id && t.status === "running"
        ? { ...t, status: "paused", remainingMs: Math.max(0, t.endAt - nowMs) }
        : t,
    )
  }
  writeTimers(next)
}

export const resumeTimer = (id: string, nowMs: number = Date.now()): void => {
  const next: Array<ActiveTimer> = []
  for (const t of getActiveTimers()) {
    next.push(
      t.id === id && t.status === "paused"
        ? { ...t, status: "running", endAt: nowMs + Math.max(1000, t.remainingMs) }
        : t,
    )
  }
  writeTimers(next)
}

export const addTimerMinutes = (id: string, minutes: number, nowMs: number = Date.now()): void => {
  const deltaMs = minutes * 60_000
  const next: Array<ActiveTimer> = []
  for (const t of getActiveTimers()) {
    if (t.id !== id) {
      next.push(t)
      continue
    }
    if (t.status === "running") {
      const rem = Math.max(0, t.endAt - nowMs) + deltaMs
      next.push({
        ...t,
        endAt: nowMs + rem,
        remainingMs: rem,
        durationSeconds: Math.max(t.durationSeconds, Math.ceil(rem / 1000)),
      })
      continue
    }
    if (t.status === "paused") {
      const rem = Math.max(0, t.remainingMs) + deltaMs
      next.push({
        ...t,
        remainingMs: rem,
        durationSeconds: Math.max(t.durationSeconds, Math.ceil(rem / 1000)),
      })
      continue
    }
    // Extending from "checking" (range low-end) or "done": start a fresh extra countdown.
    next.push({
      ...t,
      status: "running",
      endAt: nowMs + deltaMs,
      remainingMs: deltaMs,
      durationSeconds: minutes * 60,
      finishedAt: null,
      extended: true,
    })
  }
  writeTimers(next)
}

export const stopTimer = (id: string): void => {
  const current = getActiveTimers()
  const next = current.filter((t) => t.id !== id)
  if (next.length !== current.length) writeTimers(next)
}

export const dismissTimer = (id: string): void => {
  markCompletedKey(id)
  stopTimer(id)
}

/** Transitions any running Timer whose `endAt <= nowMs` to "checking" (range) or "done". */
export const tickTimers = (nowMs: number = Date.now()): void => {
  let changed = false
  const next: Array<ActiveTimer> = []
  for (const t of getActiveTimers()) {
    if (t.status !== "running" || t.endAt > nowMs) {
      next.push(t)
      continue
    }
    changed = true
    const isRangeCheck = t.highSeconds !== null && !t.extended
    next.push({
      ...t,
      status: isRangeCheck ? "checking" : "done",
      remainingMs: 0,
      finishedAt: t.endAt,
    })
  }
  if (changed) writeTimers(next)
}

export const useActiveTimers = (): ReadonlyArray<ActiveTimer> =>
  useSyncExternalStore(subscribe, getActiveTimers, () => EMPTY_TIMERS)

export const useCompletedTimerKeys = (): ReadonlyArray<string> =>
  useSyncExternalStore(subscribe, getCompletedTimerKeys, () => EMPTY_DONE)

export const isFirstTimerHintSeen = (): boolean => safeGet(HINT_SEEN_KEY) === "1"

export const markFirstTimerHintSeen = (): void => {
  safeSet(HINT_SEEN_KEY, "1")
  notify()
}

export const useFirstTimerHintSeen = (): boolean =>
  useSyncExternalStore(subscribe, isFirstTimerHintSeen, () => true)

/**
 * Ticks every 250ms while any Timer is active, and immediately re-checks on
 * `visibilitychange` (so returning from a locked screen shows finished cards
 * right away).
 */
export const useTimerClock = (active: boolean): number => {
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (!active) return undefined
    const update = () => {
      const t = Date.now()
      tickTimers(t)
      setNowMs(t)
    }
    update()
    const id = setInterval(update, 250)
    const onVisibility = () => {
      if (document.visibilityState === "visible") update()
    }
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      clearInterval(id)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [active])

  return nowMs
}
