/**
 * The editor's screens and what each needs before Continue lets the Member
 * through. Messages match the Publish Checks so the review screen can show
 * a failing check with the same words, under the card that holds it.
 */
import { type PublishCheck, publishChecks } from "@recipe-dock/domain/publish-checks"
import { recipeLimits, yieldLimits } from "@recipe-dock/domain/recipe-limits"

import type { EditorContent, RecipeContent } from "../../lib/api.ts"

/** One question per screen, then review. */
export const screens = ["name", "yield", "time", "ingredients", "steps", "photo", "review"] as const

export type Screen = (typeof screens)[number]

/** The six question screens, counted in "Step N of 6". */
export const questionCount = screens.length - 1

export const isScreen = (value: unknown): value is Screen =>
  typeof value === "string" && (screens as ReadonlyArray<string>).includes(value)

export const screenAfter = (screen: Screen): Screen =>
  screens[Math.min(screens.indexOf(screen) + 1, screens.length - 1)] ?? "review"

export const screenBefore = (screen: Screen): Screen | null =>
  screens[screens.indexOf(screen) - 1] ?? null

/** Where the Member types a fix for a problem. */
export type Field = "title" | "description" | "yield" | "time" | "ingredients" | "steps"

export interface Problem {
  readonly field: Field
  readonly message: string
}

const problem = (field: Field, message: string): Problem => ({ field, message })

const nameProblem = ({ title, description }: RecipeContent): Problem | null => {
  const t = title.trim()
  if (t.length === 0) return problem("title", "Give your recipe a name")
  if (t.length > recipeLimits.title) {
    return problem("title", `Keep the name to ${recipeLimits.title} characters`)
  }
  if (description.trim().length > recipeLimits.description) {
    return problem("description", `Keep the description to ${recipeLimits.description} characters`)
  }
  return null
}

const yieldProblem = ({ yield: y }: RecipeContent): Problem | null => {
  if (y === null || !Number.isInteger(y.count) || y.count < yieldLimits.min) {
    return problem("yield", "Pick a number from 1 to 99")
  }
  if (y.count > yieldLimits.max) return problem("yield", "Pick a number from 1 to 99")
  if (y.noun.trim().length === 0) return problem("yield", "Say what you are counting")
  return null
}

const timeProblem = ({ totalTime }: RecipeContent): Problem | null =>
  totalTime === null ? problem("time", "Pick how long it takes") : null

const ingredientsProblem = ({ ingredients }: RecipeContent): Problem | null => {
  if (ingredients.length === 0) return problem("ingredients", "Add at least one ingredient")
  if (ingredients.some(({ name }) => name.trim().length === 0)) {
    return problem("ingredients", "An ingredient has no name")
  }
  if (ingredients.length > recipeLimits.ingredients) {
    return problem("ingredients", `Keep it to ${recipeLimits.ingredients} ingredients`)
  }
  if (ingredients.some(({ name }) => name.length > recipeLimits.ingredientName)) {
    return problem(
      "ingredients",
      `Keep each ingredient name to ${recipeLimits.ingredientName} characters`,
    )
  }
  if (ingredients.some(({ note }) => note.length > recipeLimits.ingredientNote)) {
    return problem("ingredients", `Keep each note to ${recipeLimits.ingredientNote} characters`)
  }
  return null
}

const stepsProblem = ({ steps }: RecipeContent): Problem | null => {
  if (steps.length === 0) return problem("steps", "Add at least one step")
  const empty = steps.findIndex(({ text }) => text.trim().length === 0)
  if (empty !== -1) return problem("steps", `Step ${empty + 1} is empty`)
  const long = steps.findIndex(({ text }) => text.trim().length > recipeLimits.stepText)
  if (long !== -1) return problem("steps", `Step ${long + 1} is too long`)
  if (steps.length > recipeLimits.steps) {
    return problem("steps", `Keep it to ${recipeLimits.steps} steps`)
  }
  return null
}

const problemOn: Record<Screen, (content: RecipeContent) => Problem | null> = {
  name: nameProblem,
  yield: yieldProblem,
  time: timeProblem,
  ingredients: ingredientsProblem,
  steps: stepsProblem,
  photo: () => null,
  review: () => null,
}

/** What stops Continue on `screen`, if anything. */
export const screenProblem = (screen: Screen, content: RecipeContent): Problem | null =>
  problemOn[screen](content)

/** The screen where each field is edited. */
export const screenOf: Record<Field, Screen> = {
  title: "name",
  description: "name",
  yield: "yield",
  time: "time",
  ingredients: "ingredients",
  steps: "steps",
}

const checkProblem: Record<PublishCheck, (content: RecipeContent) => Problem> = {
  title: (content) => nameProblem(content) ?? problem("title", "Give your recipe a name"),
  yield: (content) => yieldProblem(content) ?? problem("yield", "Say how much it makes"),
  totalTime: () => problem("time", "Pick how long it takes"),
  ingredients: (content) =>
    ingredientsProblem(content) ?? problem("ingredients", "Add at least one ingredient"),
  steps: (content) => stepsProblem(content) ?? problem("steps", "Add at least one step"),
  links: () => problem("ingredients", "A linked recipe leads back to this one"),
  limits: (content) =>
    nameProblem(content) ??
    ingredientsProblem(content) ??
    stepsProblem(content) ??
    problem("ingredients", "Something is longer than it can be"),
  original: () => problem("title", "Confirm that this recipe matches your original"),
}

/** The failing Publish Checks (excluding Check 8, which is confirmed in its own publish dialog). */
export const publishProblems = (
  content: RecipeContent,
  checklist = publishChecks(content),
): ReadonlyArray<Problem> =>
  checklist
    .filter(({ check, passed }) => !passed && check !== "original")
    .map(({ check }) => checkProblem[check](content))

export const emptyContent = (): EditorContent => ({
  title: "",
  description: "",
  yield: { count: 1, noun: "servings" },
  totalTime: 30,
  prepMinutes: null,
  cookMinutes: null,
  ingredientSections: [],
  ingredients: [],
  steps: [],
  tips: [],
  mealTypes: [],
  cuisines: [],
  foodCategories: [],
  tags: [],
  coverPhotoId: null,
})

/** The Photo and tags screen is optional: it is done once it has a photo, facet, or tag. */
const hasExtras = ({ coverPhotoId, mealTypes, cuisines, foodCategories, tags }: EditorContent) =>
  coverPhotoId !== null ||
  mealTypes.length > 0 ||
  cuisines.length > 0 ||
  foodCategories.length > 0 ||
  tags.length > 0

/** Stages with pre-filled defaults that should only show a tick once visited. */
const visitRequiredScreens: ReadonlySet<Screen> = new Set<Screen>(["yield", "time"])

/** Whether a question screen is done, for the desktop rail's ticks. */
export const screenDone = (
  screen: Screen,
  content: EditorContent,
  visited?: ReadonlySet<Screen>,
): boolean => {
  if (screen === "review") return false
  if (visited !== undefined && visitRequiredScreens.has(screen) && !visited.has(screen)) {
    return false
  }
  return screen === "photo" ? hasExtras(content) : screenProblem(screen, content) === null
}

/**
 * Where jumping to `target` stops: the first earlier screen with a problem,
 * so the rail can't skip past a missing answer. Null when every earlier
 * screen is fine.
 */
export const firstProblemBefore = (
  target: Screen,
  content: EditorContent,
): { readonly screen: Screen; readonly problem: Problem } | null => {
  for (const screen of screens.slice(0, screens.indexOf(target))) {
    const found = screenProblem(screen, content)
    if (found !== null) return { screen, problem: found }
  }
  return null
}

/** "Skip for now" while the optional Photo and tags screen is still empty. */
export const continueLabel = (screen: Screen, content: EditorContent) =>
  screen === "photo" && !hasExtras(content) ? "Skip for now" : "Continue"

/** An id for a new Ingredient or Step, unique within the Recipe. */
export const newPartId = () => crypto.randomUUID()
