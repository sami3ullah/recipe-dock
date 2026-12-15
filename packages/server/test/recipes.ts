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
  readonly prepMinutes?: number | null
  readonly cookMinutes?: number | null
  readonly ingredientSections: ReadonlyArray<{ readonly id: string; readonly name: string }>
  readonly ingredients: ReadonlyArray<IngredientJson>
  readonly steps: ReadonlyArray<StepJson>
  /** Recipe Tips, Facets, Tags and Cover Photo are optional on the wire, defaulting to none. */
  readonly tips?: ReadonlyArray<TipJson>
  readonly mealTypes?: ReadonlyArray<string>
  readonly cuisines?: ReadonlyArray<string>
  readonly foodCategories?: ReadonlyArray<string>
  readonly tags?: ReadonlyArray<string>
  readonly coverPhotoId?: string | null
}

export type VisibilityJson = "private" | "group" | "public"

export interface RecipeJson extends RecipeContentJson {
  readonly id: string
  readonly ownerId: string
  readonly state: "draft" | "published"
  readonly visibility: VisibilityJson | null
  readonly groupIds: ReadonlyArray<string>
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

/** Asks to publish `recipe` at its version, as `as`, shared to `groupIds` if given. */
export const publish = (
  { call }: Api,
  as: string,
  recipe: Pick<RecipeJson, "id" | "version">,
  visibility: VisibilityJson = "private",
  groupIds?: ReadonlyArray<string>,
) =>
  call(`/api/recipes/${recipe.id}/publish`, {
    as,
    method: "POST",
    ...json({
      baseVersion: recipe.version,
      visibility,
      ...(groupIds === undefined ? {} : { groupIds }),
    }),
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
  readonly suggestedVisibility: VisibilityJson | null
  readonly suggestedGroupIds: ReadonlyArray<string> | null
  readonly linkedRecipes: ReadonlyArray<LinkedRecipeJson>
}

export interface LinkedRecipeJson {
  readonly id: string
  readonly access: "full" | "notShared"
  readonly title: string | null
}

/** Writes and publishes a Recipe as `as`, returning it. */
export const createPublished = async (
  api: Api,
  as: string,
  visibility: VisibilityJson = "private",
  content: RecipeContentJson = publishableRecipe(),
  groupIds?: ReadonlyArray<string>,
): Promise<RecipeJson> => {
  const draft = await createDraft(api, as, content)
  const res = await publish(api, as, draft, visibility, groupIds)
  if (!res.ok) throw new Error(`publish failed: ${res.status} ${await res.text()}`)
  return res.json<RecipeJson>()
}

/** Unpublishes a Recipe as `as`. */
export const unpublish = ({ call }: Api, as: string, id: string) =>
  call(`/api/recipes/${id}/unpublish`, { as, method: "POST" })

/** Deletes a Recipe as `as`: it moves to Recently deleted. */
export const deleteRecipe = ({ call }: Api, as: string, id: string) =>
  call(`/api/recipes/${id}`, { as, method: "DELETE" })

/** Restores a Deleted Recipe as `as`. */
export const restore = ({ call }: Api, as: string, id: string) =>
  call(`/api/recipes/${id}/restore`, { as, method: "POST" })

/** Erases a Deleted Recipe at once, as `as`. */
export const deleteForever = ({ call }: Api, as: string, id: string) =>
  call(`/api/me/recently-deleted/${id}`, { as, method: "DELETE" })

export interface RecipeSummaryJson {
  readonly id: string
  readonly title: string
  readonly tags: ReadonlyArray<string>
  readonly coverPhotoId: string | null
  readonly state: "draft" | "published"
  readonly updatedAt: number
}

/** The first page of `as`'s My Recipes. */
export const myRecipes = async ({ call }: Api, as: string) => {
  const res = await call("/api/me/recipes", { as })
  if (!res.ok) throw new Error(`my recipes failed: ${res.status} ${await res.text()}`)
  return (await res.json<{ recipes: ReadonlyArray<RecipeSummaryJson> }>()).recipes
}

export interface DeletedRecipeJson {
  readonly id: string
  readonly title: string
  readonly deletedAt: number
  readonly purgeAt: number
}

/** `as`'s Recently deleted list. */
export const recentlyDeleted = async ({ call }: Api, as: string) => {
  const res = await call("/api/me/recently-deleted", { as })
  if (!res.ok) throw new Error(`recently deleted failed: ${res.status} ${await res.text()}`)
  return (await res.json<{ recipes: ReadonlyArray<DeletedRecipeJson> }>()).recipes
}

export interface ChecklistJson {
  readonly checklist: ReadonlyArray<{ readonly check: string; readonly passed: boolean }>
}

/** The Publish Checks a 422 response says fail. */
export const failingChecks = async (res: Response) =>
  (await res.json<ChecklistJson>()).checklist
    .filter(({ passed }) => !passed)
    .map(({ check }) => check)
