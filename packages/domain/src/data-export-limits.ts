/**
 * Data Export time rules: at most once per 24 hours; download links expire
 * after 7 days. Effect-free so the browser can import this module directly.
 */

export const dataExportRateLimitHours = 24
export const dataExportExpiryDays = 7

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/** Earliest time the Member may request another Data Export after `requestedAt`. */
export const exportNextAllowedAt = (requestedAt: number) =>
  requestedAt + dataExportRateLimitHours * HOUR_MS

/** When a Data Export completed at `completedAt` expires and is erased. */
export const exportExpiresAt = (completedAt: number) => completedAt + dataExportExpiryDays * DAY_MS
