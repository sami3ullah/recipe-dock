/**
 * Account Deletion rules: 30-day grace period before full erasure, and typing
 * "delete" to confirm. Effect-free so the browser can import this directly.
 */

export const accountDeletionGraceDays = 30

const DAY_MS = 24 * 60 * 60 * 1000

/** When an account scheduled for deletion at `deletionScheduledAt` is erased. */
export const accountEraseAt = (deletionScheduledAt: number) =>
  deletionScheduledAt + accountDeletionGraceDays * DAY_MS

/** At `now`, accounts scheduled for deletion at or before this time are due for erasure. */
export const accountErasureDueBefore = (now: number) => now - accountDeletionGraceDays * DAY_MS

/** True only when the Member typed "delete" to confirm Account Deletion. */
export const matchesDeleteConfirmation = (text: string) => text.trim().toLowerCase() === "delete"
