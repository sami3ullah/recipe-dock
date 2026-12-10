/**
 * The Publish Checks: the rules a Recipe must pass to become, and stay, a
 * Published Recipe. A Draft may break any of them. Implemented once here and
 * used by the API (publish, saving a Published Recipe) and by the editor.
 *
 * Effect-free so the browser can import it without the Schema runtime.
 */
import { recipeLimits as limits, tipLimits } from "./recipe-limits.ts"
import { tagLimits } from "./recipe-tags.ts"

/**
 * What the checks read from a Recipe. Structural, so the browser can pass
 * its wire-format content as well as the server its decoded `RecipeContent`.
 */
export interface CheckedRecipe {
  /** Absent for a Recipe not saved yet, which nothing can link to. */
  readonly id?: string
  readonly title: string
  readonly description: string
  readonly yield: object | null
  readonly totalTime: number | null
  readonly ingredientSections: ReadonlyArray<{ readonly name: string }>
  readonly ingredients: ReadonlyArray<{
    readonly name: string
    readonly note: string
    readonly linkedRecipeId: string | null
  }>
  readonly steps: ReadonlyArray<{
    readonly text: string
    readonly tips?: ReadonlyArray<{ readonly text: string }>
  }>
  readonly tips?: ReadonlyArray<{ readonly text: string }>
  readonly tags?: ReadonlyArray<string>
  /** Originating Import id when this Recipe came from an Import. */
  readonly importId?: string | null
  /** Set when the owner confirmed an imported Draft matches their Original. */
  readonly checkedAgainstOriginalAt?: number | null
}

/**
 * The direct Linked Recipes of every Recipe reachable through the checked
 * Recipe's links, by Recipe id. A Recipe missing from it links to nothing.
 */
export type LinkGraph = ReadonlyMap<string, ReadonlyArray<string>>

const noLinks: LinkGraph = new Map()

/**
 * In the spec's order. Check 8 (checked against the Original, for imported
 * Drafts) joins this list with Import.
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
  /** 6. No Linked Recipe cycle, including a link to itself, anywhere its links lead. */
  "links",
  /** 7. Every other length and count limit respected. */
  "limits",
  /** 8. For Drafts from an Import only: checked against the Original, confirmed at publish time. */
  "original",
] as const

export type PublishCheck = (typeof publishCheckNames)[number]

export interface PublishCheckResult {
  readonly check: PublishCheck
  readonly passed: boolean
}

/** Every Publish Check with its result, in order. */
export type Checklist = ReadonlyArray<PublishCheckResult>

const within = (text: string, max: number) => text.length <= max

/** The Recipe's own Linked Recipes, by id. */
export const directLinks = (recipe: Pick<CheckedRecipe, "ingredients">): ReadonlyArray<string> => [
  ...new Set(recipe.ingredients.flatMap(({ linkedRecipeId: id }) => (id === null ? [] : [id]))),
]

/** True when following links from `recipe` ever comes back to a Recipe already on the way. */
const leadsToCycle = (recipe: CheckedRecipe, graph: LinkGraph): boolean => {
  const root = recipe.id ?? ""
  const linksOf = (id: string) => (id === root ? directLinks(recipe) : (graph.get(id) ?? []))
  const onPath = new Set<string>()
  const done = new Set<string>()
  const visit = (id: string): boolean => {
    if (onPath.has(id)) return true
    if (done.has(id)) return false
    onPath.add(id)
    const cycle = linksOf(id).some(visit)
    onPath.delete(id)
    done.add(id)
    return cycle
  }
  return visit(root)
}

const passes: Record<PublishCheck, (recipe: CheckedRecipe, graph: LinkGraph) => boolean> = {
  title: ({ title }) => title.trim().length > 0 && within(title, limits.title),
  yield: (recipe) => recipe.yield !== null,
  totalTime: ({ totalTime }) => totalTime !== null,
  ingredients: ({ ingredients }) =>
    ingredients.length > 0 && ingredients.every(({ name }) => name.trim().length > 0),
  steps: ({ steps }) =>
    steps.length > 0 &&
    steps.every(({ text }) => text.trim().length > 0 && within(text, limits.stepText)),
  links: (recipe, graph) => !leadsToCycle(recipe, graph),
  limits: (recipe) =>
    within(recipe.description, limits.description) &&
    recipe.ingredients.length <= limits.ingredients &&
    recipe.steps.length <= limits.steps &&
    recipe.ingredientSections.length <= limits.ingredientSections &&
    recipe.ingredientSections.every(({ name }) => within(name, limits.ingredientSectionName)) &&
    recipe.ingredients.every(
      ({ name, note }) =>
        within(name, limits.ingredientName) && within(note, limits.ingredientNote),
    ) &&
    (recipe.tags === undefined ||
      (recipe.tags.length <= tagLimits.count &&
        recipe.tags.every((tag) => within(tag, tagLimits.length)))) &&
    (recipe.tips === undefined || recipe.tips.every(({ text }) => within(text, tipLimits.text))) &&
    recipe.steps.every(
      ({ tips }) => tips === undefined || tips.every(({ text }) => within(text, tipLimits.text)),
    ),
  original: (recipe) =>
    recipe.importId === undefined ||
    recipe.importId === null ||
    (recipe.checkedAgainstOriginalAt !== undefined && recipe.checkedAgainstOriginalAt !== null),
}

/**
 * Every Publish Check for `recipe`. Check 6 follows links through `graph`;
 * without one (as in the editor) it only sees the Recipe's own links.
 */
export const publishChecks = (recipe: CheckedRecipe, graph: LinkGraph = noLinks): Checklist =>
  publishCheckNames.map((check) => ({ check, passed: passes[check](recipe, graph) }))

export const failingChecks = (checklist: Checklist): ReadonlyArray<PublishCheck> =>
  checklist.filter(({ passed }) => !passed).map(({ check }) => check)
