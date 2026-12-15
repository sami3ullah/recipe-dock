/**
 * Comment limits: the most a Comment may hold, and how many a Member may
 * post in an hour so spam can't flood a thread.
 *
 * Effect-free so the browser can import it without the Schema runtime.
 */
export const commentLimits = {
  text: 1000,
  perHour: 30,
} as const
