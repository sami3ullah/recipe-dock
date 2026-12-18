/**
 * Device-only Cook Mode state: per-Recipe progress and Ingredient ticks, the
 * first-time tutorial flag, and Cook Mode's dark/light preference (dark by
 * default). Lives in localStorage so `wipeDeviceData()` clears it on sign-out.
 */
import { yieldLimits } from "@recipe-dock/domain/recipe-limits"
import { useSyncExternalStore } from "react"

export type CookTheme = "dark" | "light"

export type CookRecipeState = {
  /** 0 = intro / not started, 1..N = current Step. */
  readonly step: number
  readonly ticked: ReadonlyArray<string>
  /** Personal scaled Yield count (1..99), or null when using the Recipe's own Yield. */
  readonly scaledYield: number | null
}

const emptyRecipeState: CookRecipeState = { step: 0, ticked: [], scaledYield: null }

const recipeKey = (recipeId: string) => `rd-cook-recipe:${recipeId}`
const tutorialKey = "rd-cook-tutorial-seen"
const themeKey = "rd-cook-theme"

const listeners = new Set<() => void>()
const cache = new Map<string, { raw: string | null; value: CookRecipeState }>()

const notify = () => {
  for (const listener of listeners) listener()
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", () => {
    cache.clear()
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

const parseRecipeState = (raw: string | null): CookRecipeState => {
  if (raw === null) return emptyRecipeState
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== "object" || parsed === null) return emptyRecipeState
    const step =
      "step" in parsed && typeof parsed.step === "number" && Number.isInteger(parsed.step)
        ? Math.max(0, parsed.step)
        : 0
    const ticked =
      "ticked" in parsed && Array.isArray(parsed.ticked)
        ? parsed.ticked.filter((id): id is string => typeof id === "string")
        : []
    const scaledYield =
      "scaledYield" in parsed &&
      typeof parsed.scaledYield === "number" &&
      Number.isInteger(parsed.scaledYield) &&
      parsed.scaledYield >= yieldLimits.min &&
      parsed.scaledYield <= yieldLimits.max
        ? parsed.scaledYield
        : null
    return { step, ticked, scaledYield }
  } catch {
    return emptyRecipeState
  }
}

export const getCookRecipeState = (recipeId: string): CookRecipeState => {
  const key = recipeKey(recipeId)
  const raw = safeGet(key)
  const hit = cache.get(key)
  if (hit !== undefined && hit.raw === raw) return hit.value
  const value = parseRecipeState(raw)
  cache.set(key, { raw, value })
  return value
}

const writeRecipeState = (recipeId: string, next: CookRecipeState): void => {
  const key = recipeKey(recipeId)
  const raw = JSON.stringify(next)
  safeSet(key, raw)
  cache.set(key, { raw, value: next })
  notify()
}

export const setCookStep = (recipeId: string, step: number): void => {
  const current = getCookRecipeState(recipeId)
  const clamped = Math.max(0, Math.floor(step))
  if (current.step === clamped) return
  writeRecipeState(recipeId, { ...current, step: clamped })
}

export const toggleIngredientTick = (recipeId: string, ingredientId: string): void => {
  const current = getCookRecipeState(recipeId)
  const has = current.ticked.includes(ingredientId)
  const ticked = has
    ? current.ticked.filter((id) => id !== ingredientId)
    : [...current.ticked, ingredientId]
  writeRecipeState(recipeId, { ...current, ticked })
}

export const setScaledYield = (recipeId: string, count: number | null): void => {
  const current = getCookRecipeState(recipeId)
  const next =
    count === null ? null : Math.max(yieldLimits.min, Math.min(yieldLimits.max, Math.round(count)))
  if (current.scaledYield === next) return
  writeRecipeState(recipeId, { ...current, scaledYield: next })
}

export const useCookRecipeState = (recipeId: string): CookRecipeState =>
  useSyncExternalStore(
    subscribe,
    () => getCookRecipeState(recipeId),
    () => emptyRecipeState,
  )

export const isCookTutorialSeen = (): boolean => safeGet(tutorialKey) === "1"

export const markCookTutorialSeen = (): void => {
  safeSet(tutorialKey, "1")
  notify()
}

export const useCookTutorialSeen = (): boolean =>
  useSyncExternalStore(subscribe, isCookTutorialSeen, () => true)

export const getCookTheme = (): CookTheme => (safeGet(themeKey) === "light" ? "light" : "dark")

export const setCookTheme = (theme: CookTheme): void => {
  safeSet(themeKey, theme)
  notify()
}

export const useCookTheme = (): CookTheme =>
  useSyncExternalStore(subscribe, getCookTheme, () => "dark")

export type RevealOrigin = { readonly x: number; readonly y: number }

let pendingRevealOrigin: RevealOrigin | null = null

/** Records where the user tapped to enter Cook Mode for the circle reveal (null skips animation). */
export const setCookRevealOrigin = (origin: RevealOrigin | null): void => {
  pendingRevealOrigin = origin
}

/** Reads and clears the pending reveal origin on Cook Mode mount. */
export const consumeCookRevealOrigin = (): RevealOrigin | null => {
  const origin = pendingRevealOrigin
  pendingRevealOrigin = null
  return origin
}
