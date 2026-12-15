/**
 * How long a Deleted Recipe waits in Recently deleted before the daily
 * cleanup erases it, matching Account Deletion's grace period.
 *
 * Effect-free so the browser can import it without the Schema runtime.
 */
export const recentlyDeletedDays = 30

const DAY = 24 * 60 * 60 * 1000

/** When a Recipe deleted at `deletedAt` is erased. */
export const purgeAtOf = (deletedAt: number) => deletedAt + recentlyDeletedDays * DAY

/** At `now`, Recipes deleted at or before this time are due to be erased. */
export const purgeDueBefore = (now: number) => now - recentlyDeletedDays * DAY

/** Whole days left before `purgeAt`, counting a part day as a day; never below 0. */
export const daysLeft = (purgeAt: number, now: number) =>
  Math.max(0, Math.ceil((purgeAt - now) / DAY))
