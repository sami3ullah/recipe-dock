/**
 * Total Time is the owner's estimate, picked from six presets and stored as
 * whole minutes. "1 to 2 hours" is stored as its upper end (120) and
 * "2+ hours" as 180, so a time read by Import rounds up to the next preset
 * and the list filters (up to 15, 30, 60 min, 1-2 h, over 2 h) stay exact.
 *
 * Effect-free so the browser can import it without the Schema runtime.
 */
export const totalTimePresets = [
  { minutes: 15, label: "15 min" },
  { minutes: 30, label: "30 min" },
  { minutes: 45, label: "45 min" },
  { minutes: 60, label: "1 hour" },
  { minutes: 120, label: "1 to 2 hours" },
  { minutes: 180, label: "2+ hours" },
] as const

export type TotalTimeMinutes = (typeof totalTimePresets)[number]["minutes"]

export const totalTimeMinutes = totalTimePresets.map(({ minutes }) => minutes)

/** "45 min", "1 to 2 hours". */
export const totalTimeLabel = (minutes: number): string =>
  totalTimePresets.find((preset) => preset.minutes === minutes)?.label ?? `${minutes} min`

/**
 * The five Total Time filter chips shown on every Recipe list and on search
 * results. Ranges are inclusive on both ends when present.
 */
export const totalTimeChips = [
  { id: "15m", label: "15 min", minMinutes: null, maxMinutes: 15 },
  { id: "30m", label: "30 min", minMinutes: null, maxMinutes: 30 },
  { id: "1h", label: "1 h", minMinutes: null, maxMinutes: 60 },
  { id: "1-2h", label: "1-2 h", minMinutes: 61, maxMinutes: 120 },
  { id: "2h+", label: "2 h+", minMinutes: 121, maxMinutes: null },
] as const

export type TotalTimeRange = (typeof totalTimeChips)[number]["id"]

export const totalTimeRangeIds = totalTimeChips.map(({ id }) => id)

export const totalTimeRangeBounds = (
  range: TotalTimeRange,
): { readonly minMinutes: number | null; readonly maxMinutes: number | null } => {
  const chip = totalTimeChips.find(({ id }) => id === range)
  return chip === undefined
    ? { minMinutes: null, maxMinutes: null }
    : { minMinutes: chip.minMinutes, maxMinutes: chip.maxMinutes }
}

/** True when `totalTime` falls within `range` (or when no range is active). */
export const matchesTotalTimeRange = (
  totalTime: number | null,
  range: TotalTimeRange | null,
): boolean => {
  if (range === null) return true
  if (totalTime === null) return false
  const { minMinutes, maxMinutes } = totalTimeRangeBounds(range)
  if (minMinutes !== null && totalTime < minMinutes) return false
  if (maxMinutes !== null && totalTime > maxMinutes) return false
  return true
}
