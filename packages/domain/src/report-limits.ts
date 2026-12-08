/**
 * Report and moderation constants and pure helpers. Kept free of Effect so
 * the browser can import this module directly.
 */

export const reportReasons = ["spam", "abusive", "illegal", "other"] as const
export type ReportReason = (typeof reportReasons)[number]

export const reportTargetKinds = ["recipe", "comment"] as const
export type ReportTargetKind = (typeof reportTargetKinds)[number]

export const reportStatuses = ["open", "dismissed", "hidden", "restored"] as const
export type ReportStatus = (typeof reportStatuses)[number]

export const reportLimits = {
  /** Optional Reporter note on a Report. */
  details: 500,
  /** Moderator reason when hiding content or suspending an account. */
  reason: 500,
} as const

/** Days a suspended Member may still download their data before removal. */
export const suspensionGraceDays = 30

const DAY_MS = 24 * 60 * 60 * 1000

/** When a suspended account is due for removal (30 days after suspension). */
export const suspensionRemoveAt = (suspendedAt: number) =>
  suspendedAt + suspensionGraceDays * DAY_MS
