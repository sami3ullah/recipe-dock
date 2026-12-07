/**
 * The Publish Checks: the rules a Recipe must pass to become, and stay, a
 * Published Recipe. A Draft may break any of them. Implemented once here and
 * used by the API (publish, saving a Published Recipe) and by the editor.
 *
 * Effect-free so the browser can import it without the Schema runtime.
 */
import { recipeLimits as limits } from "./recipe-limits.ts"

/**
 * What the checks read from a Recipe. Structural, so the browser can pass
 * its wire-format content as well as the server its decoded `RecipeContent`.
 */
export interface CheckedRecipe {
  readonly title: string
  readonly description: string
  readonly yield: object | null
  readonly totalTime: number | null
  readonly ingredientSections: ReadonlyArray<{ readonly name: string }>
  readonly ingredients: ReadonlyArray<{ readonly name: string; readonly note: string }>
  readonly steps: ReadonlyArray<{ readonly text: string }>
}

/**
 * In the spec's order. Check 6 (no Linked Recipe cycle) and check 8
 * (checked against the Original, for imported Drafts) join this list with
 * Linked Recipes and Import.
 */
export const publishCheckNames = [
  /** 1. Title present (up to 80 characters). */
  "title",
  /** 2. Yield present. */
  "yield",
  /** 3. Total Time present. */
  "totalTime",
  /** 4. At least one Ingredient, each with a name. */
  "ingredients",
  /** 5. At least one Step, each non-empty and up to 250 characters. */
  "steps",
  /** 7. Every other length and count limit respected. */
  "limits",
] as const

export type PublishCheck = (typeof publishCheckNames)[number]

export interface PublishCheckResult {
  readonly check: PublishCheck
  readonly passed: boolean
}

/** Every Publish Check with its result, in order. */
export type Checklist = ReadonlyArray<PublishCheckResult>

const within = (text: string, max: number) => text.length <= max

const passes: Record<PublishCheck, (recipe: CheckedRecipe) => boolean> = {
  title: ({ title }) => title.trim().length > 0 && within(title, limits.title),
  yield: (recipe) => recipe.yield !== null,
  totalTime: ({ totalTime }) => totalTime !== null,
  ingredients: ({ ingredients }) =>
    ingredients.length > 0 && ingredients.every(({ name }) => name.trim().length > 0),
  steps: ({ steps }) =>
    steps.length > 0 &&
    steps.every(({ text }) => text.trim().length > 0 && within(text, limits.stepText)),
  limits: (recipe) =>
    within(recipe.description, limits.description) &&
    recipe.ingredients.length <= limits.ingredients &&
    recipe.steps.length <= limits.steps &&
    recipe.ingredientSections.length <= limits.ingredientSections &&
    recipe.ingredientSections.every(({ name }) => within(name, limits.ingredientSectionName)) &&
    recipe.ingredients.every(
      ({ name, note }) =>
        within(name, limits.ingredientName) && within(note, limits.ingredientNote),
    ),
}

export const publishChecks = (recipe: CheckedRecipe): Checklist =>
  publishCheckNames.map((check) => ({ check, passed: passes[check](recipe) }))

export const failingChecks = (checklist: Checklist): ReadonlyArray<PublishCheck> =>
  checklist.filter(({ passed }) => !passed).map(({ check }) => check)
