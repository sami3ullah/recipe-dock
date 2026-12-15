/**
 * Tags help others find a Recipe. They are optional and never block
 * publishing. The editor offers this short, culture-neutral list plus the
 * Tags the Member wrote themselves on their own Recipes, which are suggested
 * only to them.
 *
 * Effect-free so the browser can import it without the Schema runtime.
 */
export const tagLimits = { length: 30, count: 10 } as const

export const suggestedTags = [
  "spicy",
  "sweet",
  "vegetarian",
  "quick",
  "dessert",
  "snack",
  "baking",
  "drink",
  "festive",
  "everyday",
] as const

/** A Tag as it is kept: trimmed and lowercased. */
export const normalTag = (text: string): string => text.trim().toLowerCase()
