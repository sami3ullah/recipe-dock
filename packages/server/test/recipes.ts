/**
 * Recipe helpers for API tests. Payloads are plain JSON as the browser sends
 * them, so tests exercise the real wire format.
 */
import type { setup } from "./harness.ts"

export const json = (body: unknown): RequestInit => ({
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
})

export interface QuantityJson {
  readonly amount: number
  readonly upTo: number | null
}

export interface IngredientJson {
  readonly id: string
  readonly sectionId: string | null
  readonly quantity: QuantityJson | null
  readonly unit: string | null
  readonly name: string
  readonly note: string
  readonly optional: boolean
  readonly linkedRecipeId: string | null
}

export interface TipJson {
  readonly id: string
  readonly kind: "advice" | "warning"
  readonly text: string
}

export interface StepJson {
  readonly id: string
  readonly text: string
  readonly ingredients: ReadonlyArray<{
    readonly ingredientId: string
    readonly amount: QuantityJson | null
  }>
  /** Optional on the wire: Recipes written before Tips have none. */
  readonly tips?: ReadonlyArray<TipJson>
}

export interface RecipeContentJson {
  readonly title: string
  readonly description: string
  readonly yield: { readonly count: number; readonly noun: string } | null
  readonly totalTime: number | null
  readonly ingredientSections: ReadonlyArray<{ readonly id: string; readonly name: string }>
  readonly ingredients: ReadonlyArray<IngredientJson>
  readonly steps: ReadonlyArray<StepJson>
  /** Recipe Tips, Tags and Cover Photo are optional on the wire, defaulting to none. */
  readonly tips?: ReadonlyArray<TipJson>
  readonly tags?: ReadonlyArray<string>
  readonly coverPhotoId?: string | null
}

export interface RecipeJson extends RecipeContentJson {
  readonly id: string
  readonly ownerId: string
  readonly state: "draft" | "published"
  readonly visibility: "private" | "public" | null
  readonly version: number
  readonly createdAt: number
  readonly updatedAt: number
  readonly firstPublishedAt: number | null
  readonly firstPublicAt: number | null
}

let nextId = 0
const partId = (prefix: string) => `${prefix}-${++nextId}`

export const ingredient = (name: string, more: Partial<IngredientJson> = {}): IngredientJson => ({
  id: partId("ing"),
  sectionId: null,
  quantity: null,
  unit: null,
  name,
  note: "",
  optional: false,
  linkedRecipeId: null,
  ...more,
})

export const step = (text: string, more: Partial<StepJson> = {}): StepJson => ({
  id: partId("step"),
  text,
  ingredients: [],
  ...more,
})

export const tip = (text: string, kind: TipJson["kind"] = "advice"): TipJson => ({
  id: partId("tip"),
  kind,
  text,
})

/** An empty Draft, as the editor starts one. */
export const newRecipe = (more: Partial<RecipeContentJson> = {}): RecipeContentJson => ({
  title: "",
  description: "",
  yield: null,
  totalTime: null,
  ingredientSections: [],
  ingredients: [],
  steps: [],
  ...more,
})

/** A Recipe that passes every Publish Check. */
export const publishableRecipe = (more: Partial<RecipeContentJson> = {}): RecipeContentJson =>
  newRecipe({
    title: "Chicken karahi",
    description: "Friday nights at Nani's.",
    yield: { count: 4, noun: "servings" },
    totalTime: 45,
    ingredients: [
      ingredient("chicken", { quantity: { amount: 500, upTo: null }, unit: "g" }),
      ingredient("tomatoes", { quantity: { amount: 3, upTo: 4 } }),
      ingredient("salt", { note: "to taste" }),
    ],
    steps: [step("Brown the chicken in hot oil."), step("Add tomatoes and cook down.")],
    ...more,
  })

type Api = ReturnType<typeof setup>

/** Writes a Draft as `as`, returning it. */
export const createDraft = async (
  { call }: Api,
  as: string,
  content: RecipeContentJson = newRecipe(),
): Promise<RecipeJson> => {
  const res = await call("/api/recipes", { as, method: "POST", ...json(content) })
  if (!res.ok) throw new Error(`create failed: ${res.status} ${await res.text()}`)
  return res.json<RecipeJson>()
}

/** Asks to publish `recipe` at its version, as `as`. */
export const publish = (
  { call }: Api,
  as: string,
  recipe: Pick<RecipeJson, "id" | "version">,
  visibility: "private" | "public" = "private",
) =>
  call(`/api/recipes/${recipe.id}/publish`, {
    as,
    method: "POST",
    ...json({ baseVersion: recipe.version, visibility }),
  })

/** Saves `content` over `recipe` at its version, as `as`. */
export const save = (
  { call }: Api,
  as: string,
  recipe: Pick<RecipeJson, "id" | "version">,
  content: RecipeContentJson,
) =>
  call(`/api/recipes/${recipe.id}`, {
    as,
    method: "PUT",
    ...json({ baseVersion: recipe.version, content }),
  })

/** Opens a Recipe as `as`. */
export const open = ({ call }: Api, as: string | undefined, id: string) =>
  call(`/api/recipes/${id}`, as === undefined ? {} : { as })

export interface RecipeDetailJson {
  readonly recipe: RecipeJson
  readonly author: { readonly id: string; readonly displayName: string }
  readonly suggestedVisibility: "private" | "public" | null
}

/** Writes and publishes a Recipe as `as`, returning it. */
export const createPublished = async (
  api: Api,
  as: string,
  visibility: "private" | "public" = "private",
  content: RecipeContentJson = publishableRecipe(),
): Promise<RecipeJson> => {
  const draft = await createDraft(api, as, content)
  const res = await publish(api, as, draft, visibility)
  if (!res.ok) throw new Error(`publish failed: ${res.status} ${await res.text()}`)
  return res.json<RecipeJson>()
}

export interface ChecklistJson {
  readonly checklist: ReadonlyArray<{ readonly check: string; readonly passed: boolean }>
}

/** The Publish Checks a 422 response says fail. */
export const failingChecks = async (res: Response) =>
  (await res.json<ChecklistJson>()).checklist
    .filter(({ passed }) => !passed)
    .map(({ check }) => check)
