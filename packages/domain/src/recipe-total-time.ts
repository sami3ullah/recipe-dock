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
