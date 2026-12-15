/**
 * Pure mapping from the AI reader's structured output to a Recipe Dock Draft.
 *
 * Rules from spec #32 / ticket #48:
 * - Units mapped to the fixed list, else no unit with original wording in the note
 * - Total Time rounded up to the next preset or left empty
 * - Ingredient Sections, Step-Ingredient links and Tips filled
 * - A Step duplicating a Tip is dropped
 * - Tags are only returned as suggestions (from the fixed list), never applied to the Draft
 * - Untranslatable names keep the original word in brackets
 */
import * as Schema from "effect/Schema"

import { unitOfWord } from "./ingredient-line.ts"
import type {
  Ingredient,
  IngredientSection,
  MarkedSpot,
  Quantity,
  RecipeContent,
  RecipeId,
  Step,
  StepIngredient,
  Tag,
  Tip,
  TotalTime,
  Unit,
  Yield,
} from "./recipe.ts"
import { MarkedSpotField, MarkedSpotReason } from "./recipe.ts"
import { storageLimits, tipLimits, yieldLimits } from "./recipe-limits.ts"
import { normalTag, suggestedTags as fixedSuggestedTags } from "./recipe-tags.ts"
import { totalTimePresets } from "./recipe-total-time.ts"

const DAY_MS = 86_400_000

/** The next 00:00 UTC strictly after `nowMs`. */
export const nextUtcMidnightMs = (nowMs: number): number =>
  (Math.floor(nowMs / DAY_MS) + 1) * DAY_MS

/** Rounds positive minutes up to the next Total Time preset, or null if absent/non-positive. */
export const roundTotalTimeMinutes = (minutes: number | null): TotalTime | null => {
  if (minutes === null || !Number.isFinite(minutes) || minutes <= 0) return null
  for (const preset of totalTimePresets) {
    if (minutes <= preset.minutes) return preset.minutes
  }
  return 180
}

/** Schema validated against the JSON returned by the AiReader. */
export const AiIngredient = Schema.Struct({
  section: Schema.NullOr(Schema.String),
  name: Schema.String,
  originalName: Schema.optional(Schema.NullOr(Schema.String)),
  englishName: Schema.optional(Schema.NullOr(Schema.String)),
  quantity: Schema.NullOr(Schema.String),
  unit: Schema.NullOr(Schema.String),
  note: Schema.optional(Schema.NullOr(Schema.String)),
  optional: Schema.optional(Schema.Boolean),
  /** 0-based index into `recipes` when this Ingredient is another part from the same Import. */
  linkedRecipeIndex: Schema.optional(Schema.NullOr(Schema.Int)),
})
export type AiIngredient = typeof AiIngredient.Type

export const AiStep = Schema.Struct({
  text: Schema.String,
  ingredientIndices: Schema.optional(Schema.Array(Schema.Int)),
})
export type AiStep = typeof AiStep.Type

export const AiTip = Schema.Struct({
  kind: Schema.Literals(["do", "dont", "tip", "advice", "warning"]),
  text: Schema.String,
  appliesToStep: Schema.NullOr(Schema.Int),
})
export type AiTip = typeof AiTip.Type

export const AiMarkedSpot = Schema.Struct({
  field: MarkedSpotField,
  /** 0-based index into ingredients, steps or tips when applicable, else null. */
  index: Schema.NullOr(Schema.Int),
  reason: MarkedSpotReason,
  /** Cut-out line or excerpt from the Original, or null when guessed / absent. */
  originalExcerpt: Schema.NullOr(Schema.String),
  /** 1-based page number when Original is photos, or null. */
  originalPage: Schema.NullOr(Schema.Int),
})
export type AiMarkedSpot = typeof AiMarkedSpot.Type

export const AiRecipe = Schema.Struct({
  title: Schema.String,
  description: Schema.optional(Schema.NullOr(Schema.String)),
  yieldCount: Schema.NullOr(Schema.Number),
  yieldNoun: Schema.NullOr(Schema.String),
  totalTimeMinutes: Schema.NullOr(Schema.Number),
  ingredients: Schema.Array(AiIngredient),
  steps: Schema.Array(AiStep),
  tips: Schema.Array(AiTip),
  suggestedTags: Schema.optional(Schema.Array(Schema.String)),
  markedSpots: Schema.optional(Schema.Array(AiMarkedSpot)),
})
export type AiRecipe = typeof AiRecipe.Type

export const AiOutput = Schema.Struct({
  isRecipe: Schema.Boolean,
  recipes: Schema.Array(AiRecipe),
})
export type AiOutput = typeof AiOutput.Type

const vulgarFractions: Readonly<Record<string, number>> = {
  "½": 1 / 2,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "¼": 1 / 4,
  "¾": 3 / 4,
  "⅕": 1 / 5,
  "⅛": 1 / 8,
  "⅜": 3 / 8,
  "⅝": 5 / 8,
  "⅞": 7 / 8,
}
const vulgar = Object.keys(vulgarFractions).join("")
const round3 = (n: number) => Math.round(n * 1000) / 1000

const parseAmount = (raw: string): { readonly value: number; readonly rest: string } | null => {
  const text = raw.trimStart()
  const mixed = /^(\d+)\s+(\d+)\/(\d+)/.exec(text)
  if (mixed !== null) {
    const [all, whole, top, bottom] = mixed
    if (Number(bottom) === 0) return null
    return {
      value: round3(Number(whole) + Number(top) / Number(bottom)),
      rest: text.slice(all.length),
    }
  }
  const fraction = /^(\d+)\/(\d+)/.exec(text)
  if (fraction !== null) {
    const [all, top, bottom] = fraction
    if (Number(bottom) === 0) return null
    return { value: round3(Number(top) / Number(bottom)), rest: text.slice(all.length) }
  }
  const withVulgar = new RegExp(`^(\\d+(?:[.,]\\d+)?)?\\s*([${vulgar}])`).exec(text)
  if (withVulgar !== null) {
    const [all, whole, part] = withVulgar
    const value = Number((whole ?? "0").replace(",", ".")) + (vulgarFractions[part ?? ""] ?? 0)
    return { value: round3(value), rest: text.slice(all.length) }
  }
  const decimal = /^(\d+(?:[.,]\d+)?|[.,]\d+)/.exec(text)
  if (decimal !== null) {
    const [all] = decimal
    return { value: round3(Number(all.replace(",", "."))), rest: text.slice(all.length) }
  }
  return null
}

const parseQuantity = (raw: string | null): Quantity | null => {
  if (raw === null) return null
  const text = raw.trim()
  if (text === "") return null
  const first = parseAmount(text)
  if (
    first === null ||
    !Number.isFinite(first.value) ||
    first.value <= 0 ||
    first.value >= 100_000
  ) {
    return null
  }
  const range = /^\s*(?:-|–|to\s)\s*/i.exec(first.rest)
  if (range !== null) {
    const second = parseAmount(first.rest.slice(range[0].length))
    if (
      second !== null &&
      Number.isFinite(second.value) &&
      second.value > first.value &&
      second.value < 100_000
    ) {
      return { amount: first.value, upTo: second.value }
    }
  }
  return { amount: first.value, upTo: null }
}

const mapUnit = (
  raw: string | null,
): { readonly unit: Unit | null; readonly leftover: string | null } => {
  if (raw === null) return { unit: null, leftover: null }
  const trimmed = raw.trim()
  if (trimmed === "") return { unit: null, leftover: null }
  if (/^(?:fl\.?\s*oz\.?|fluid\s+ounces?)$/i.test(trimmed)) {
    return { unit: "fl oz", leftover: null }
  }
  const mapped = unitOfWord(trimmed)
  if (mapped !== null) return { unit: mapped, leftover: null }
  return { unit: null, leftover: trimmed }
}

const clip = (value: string, max: number): string => value.trim().slice(0, max).trim()

const formatName = (ing: AiIngredient): string => {
  const base = ing.name.trim()
  const orig = ing.originalName?.trim() ?? ""
  const eng = ing.englishName?.trim() ?? ""
  if (orig !== "" && eng !== "" && orig.toLowerCase() !== eng.toLowerCase()) {
    // Keep original word with English gloss in brackets if not already bracketed.
    if (base.includes("(") && base.includes(")")) return clip(base, storageLimits.text)
    if (base.toLowerCase() === orig.toLowerCase()) {
      return clip(`${orig} (${eng})`, storageLimits.text)
    }
    return clip(`${base} (${orig})`, storageLimits.text)
  }
  return clip(base, storageLimits.text)
}

const normalizeForDedup = (text: string): string =>
  text
    .trim()
    .toLowerCase()
    .replace(/^(?:note|tip|warning|hint|do|don't|dont)\s*:\s*/i, "")
    .replace(/[.!?]+$/g, "")
    .replace(/\s+/g, " ")

const fixedTagSet: ReadonlySet<string> = new Set(fixedSuggestedTags)

export interface MappedDraft {
  readonly content: RecipeContent
  readonly suggestedTags: ReadonlyArray<Tag>
  readonly markedSpots: ReadonlyArray<MarkedSpot>
}

export type MappedImport =
  | { readonly kind: "not_a_recipe" }
  | {
      readonly kind: "recipe"
      readonly content: RecipeContent
      readonly suggestedTags: ReadonlyArray<Tag>
      readonly markedSpots: ReadonlyArray<MarkedSpot>
    }

export type MappedImports =
  | { readonly kind: "not_a_recipe" }
  | {
      readonly kind: "recipes"
      readonly drafts: ReadonlyArray<MappedDraft>
    }

/** True when adding edge `from -> to` would introduce a cycle in `edges`. */
const wouldCycle = (edges: ReadonlyMap<number, ReadonlySet<number>>, from: number, to: number) => {
  if (from === to) return true
  const visited = new Set<number>()
  const stack = [to]
  while (stack.length > 0) {
    const current = stack.pop()!
    if (current === from) return true
    if (visited.has(current)) continue
    visited.add(current)
    for (const next of edges.get(current) ?? []) {
      if (!visited.has(next)) stack.push(next)
    }
  }
  return false
}

const mapOneAiRecipe = (
  first: AiRecipe,
  recipeIndex: number,
  recipeIds: ReadonlyArray<RecipeId>,
  edges: Map<number, Set<number>>,
): MappedDraft => {
  const sectionIds = new Map<string, string>()
  const ingredientSections: Array<IngredientSection> = []
  const getSectionId = (rawSection: string | null): string | null => {
    if (rawSection === null) return null
    const name = clip(rawSection, storageLimits.text)
    if (name === "") return null
    const key = name.toLowerCase()
    const existing = sectionIds.get(key)
    if (existing !== undefined) return existing
    const id = `sec-${ingredientSections.length + 1}`
    sectionIds.set(key, id)
    ingredientSections.push({ id, name })
    return id
  }

  const ingredients: Array<Ingredient> = []
  const ingredientIdByIndex = new Map<number, string>()

  for (const [index, raw] of first.ingredients.slice(0, storageLimits.list).entries()) {
    const name = formatName(raw)
    if (name === "") continue
    const id = `ing-${ingredients.length + 1}`
    const { unit, leftover } = mapUnit(raw.unit)
    const rawNote = raw.note?.trim() ?? ""
    const note = clip(
      leftover !== null && rawNote !== ""
        ? `${leftover}, ${rawNote}`
        : leftover !== null
          ? leftover
          : rawNote,
      storageLimits.text,
    )
    let linkedRecipeId: RecipeId | null = null
    const targetIdx = raw.linkedRecipeIndex
    if (
      targetIdx !== undefined &&
      targetIdx !== null &&
      targetIdx >= 0 &&
      targetIdx < recipeIds.length &&
      targetIdx !== recipeIndex &&
      !wouldCycle(edges, recipeIndex, targetIdx)
    ) {
      const targetId = recipeIds[targetIdx]
      if (targetId !== undefined) {
        linkedRecipeId = targetId
        const set = edges.get(recipeIndex) ?? new Set<number>()
        set.add(targetIdx)
        edges.set(recipeIndex, set)
      }
    }
    ingredientIdByIndex.set(index, id)
    ingredients.push({
      id,
      sectionId: getSectionId(raw.section),
      quantity: parseQuantity(raw.quantity),
      unit,
      name,
      note,
      optional: raw.optional ?? false,
      linkedRecipeId,
    })
  }

  // Collect normalized tip texts so any Step duplicating a Tip is dropped.
  const tipTexts = new Set(first.tips.map((t) => normalizeForDedup(t.text)).filter((t) => t !== ""))

  const keptSteps: Array<{ readonly oldIndex1Based: number; readonly step: Step }> = []
  const oldToNewStep = new Map<number, number>()
  const stepIdByOldIndex = new Map<number, string>()

  for (const [index, raw] of first.steps.slice(0, storageLimits.list).entries()) {
    const text = clip(raw.text, storageLimits.text)
    if (text === "") continue
    if (tipTexts.has(normalizeForDedup(text))) continue
    const seen = new Set<string>()
    const links: Array<StepIngredient> = []
    for (const ingIdx of raw.ingredientIndices ?? []) {
      const ingredientId = ingredientIdByIndex.get(ingIdx)
      if (ingredientId !== undefined && !seen.has(ingredientId)) {
        seen.add(ingredientId)
        links.push({ ingredientId, amount: null })
      }
    }
    const newIndex = keptSteps.length
    const stepId = `step-${newIndex + 1}`
    oldToNewStep.set(index + 1, newIndex)
    stepIdByOldIndex.set(index, stepId)
    keptSteps.push({
      oldIndex1Based: index + 1,
      step: {
        id: stepId,
        text,
        ingredients: links,
        tips: [],
        disabledTimers: [],
      },
    })
  }

  const recipeTips: Array<Tip> = []
  const stepTipsByNewIndex = new Map<number, Array<Tip>>()
  const tipIdByOldIndex = new Map<number, string>()
  let tipSeq = 0

  for (const [index, raw] of first.tips.entries()) {
    const text = clip(raw.text, tipLimits.text)
    if (text === "") continue
    tipSeq += 1
    const tip: Tip = {
      id: `tip-${tipSeq}`,
      kind: raw.kind === "dont" || raw.kind === "warning" ? "warning" : "advice",
      text,
    }
    tipIdByOldIndex.set(index, tip.id)
    const targetStep = raw.appliesToStep !== null ? oldToNewStep.get(raw.appliesToStep) : undefined
    if (targetStep !== undefined) {
      const bucket = stepTipsByNewIndex.get(targetStep) ?? []
      bucket.push(tip)
      stepTipsByNewIndex.set(targetStep, bucket)
    } else {
      recipeTips.push(tip)
    }
  }

  const steps: Array<Step> = keptSteps.map(({ step }, idx) => ({
    id: step.id,
    text: step.text,
    ingredients: step.ingredients,
    tips: stepTipsByNewIndex.get(idx) ?? [],
    disabledTimers: step.disabledTimers,
  }))

  let recipeYield: Yield | null = null
  if (first.yieldCount !== null && Number.isFinite(first.yieldCount)) {
    const count = Math.round(first.yieldCount)
    const noun = clip(first.yieldNoun ?? "servings", yieldLimits.noun)
    if (count >= yieldLimits.min && count <= yieldLimits.max && noun !== "") {
      recipeYield = { count, noun }
    }
  }

  const seenTags = new Set<string>()
  const suggestedTags: Array<Tag> = []
  for (const raw of first.suggestedTags ?? []) {
    const normalized = normalTag(raw)
    if (fixedTagSet.has(normalized) && !seenTags.has(normalized)) {
      seenTags.add(normalized)
      suggestedTags.push(normalized)
    }
  }

  const markedSpots: Array<MarkedSpot> = []
  const seenSpotKeys = new Set<string>()
  for (const raw of (first.markedSpots ?? []).slice(0, storageLimits.list)) {
    let partId: string | null = null
    if (raw.field === "ingredient") {
      if (raw.index === null) continue
      const resolved = ingredientIdByIndex.get(raw.index)
      if (resolved === undefined) continue
      partId = resolved
    } else if (raw.field === "step") {
      if (raw.index === null) continue
      const resolved = stepIdByOldIndex.get(raw.index)
      if (resolved === undefined) continue
      partId = resolved
    } else if (raw.field === "tip") {
      if (raw.index === null) continue
      const resolved = tipIdByOldIndex.get(raw.index)
      if (resolved === undefined) continue
      partId = resolved
    }
    const dedupKey = `${raw.field}:${partId ?? ""}`
    if (seenSpotKeys.has(dedupKey)) continue
    seenSpotKeys.add(dedupKey)
    const excerpt =
      raw.reason === "guessed" || raw.originalExcerpt === null
        ? null
        : clip(raw.originalExcerpt, storageLimits.text) || null
    const page =
      raw.originalPage !== null && Number.isInteger(raw.originalPage) && raw.originalPage >= 1
        ? raw.originalPage
        : null
    markedSpots.push({
      id: `spot-${markedSpots.length + 1}`,
      field: raw.field,
      partId,
      reason: raw.reason,
      originalExcerpt: excerpt,
      originalPage: page,
    })
  }

  return {
    content: {
      title: clip(first.title, storageLimits.text),
      description: clip(first.description ?? "", storageLimits.text),
      yield: recipeYield,
      totalTime: roundTotalTimeMinutes(first.totalTimeMinutes),
      prepMinutes: null,
      cookMinutes: null,
      ingredientSections,
      ingredients,
      steps,
      tips: recipeTips,
      mealTypes: [],
      cuisines: [],
      foodCategories: [],
      tags: [],
      coverPhotoId: null,
    },
    suggestedTags,
    markedSpots,
  }
}

/**
 * Maps validated AI output into one or more Drafts, wiring Linked Recipe links
 * between parts used in other parts (acyclic, no self-links) and mapping
 * uncertain/guessed `markedSpots` to stable `partId`s.
 */
export const mapAiOutputToDrafts = (
  output: AiOutput,
  recipeIds: ReadonlyArray<RecipeId> = [],
): MappedImports => {
  if (!output.isRecipe || output.recipes.length === 0) {
    return { kind: "not_a_recipe" }
  }
  const edges = new Map<number, Set<number>>()
  const drafts = output.recipes.map((recipe, idx) => mapOneAiRecipe(recipe, idx, recipeIds, edges))
  return { kind: "recipes", drafts }
}

/** Maps validated AI output into a single Draft (first recipe). */
export const mapAiOutputToDraft = (output: AiOutput): MappedImport => {
  const mapped = mapAiOutputToDrafts(output)
  if (mapped.kind === "not_a_recipe") return mapped
  const first = mapped.drafts[0]
  if (first === undefined) return { kind: "not_a_recipe" }
  return {
    kind: "recipe",
    content: first.content,
    suggestedTags: first.suggestedTags,
    markedSpots: first.markedSpots,
  }
}
