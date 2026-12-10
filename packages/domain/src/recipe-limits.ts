/**
 * Length and count limits a Published Recipe must respect (Publish Checks 1,
 * 5 and 7). A Draft may break them. `storageLimits` are the far larger caps
 * the API accepts at all, so a Draft can't grow without bound.
 *
 * Effect-free so the browser can import it without the Schema runtime.
 */
export const recipeLimits = {
  title: 80,
  description: 200,
  ingredientName: 80,
  ingredientNote: 60,
  ingredientSectionName: 60,
  stepText: 250,
  ingredients: 60,
  steps: 60,
  ingredientSections: 10,
} as const

export const storageLimits = {
  text: 2000,
  list: 200,
} as const

/** Yield is a whole number from 1 to 99 plus what it counts ("servings", "jar"). */
export const yieldLimits = { min: 1, max: 99, noun: 30 } as const

/** The "Of what" choices the editor offers before "Something else". */
export const yieldNouns = [
  "servings",
  "pieces",
  "sandwiches",
  "pizzas",
  "jars",
  "loaves",
  "cups",
] as const

/**
 * Tips, Tags and Cover Photos never block publishing, so their limits hold
 * for Drafts too: the editor can't exceed them and the API refuses more.
 */
export const tipLimits = { text: 200 } as const
