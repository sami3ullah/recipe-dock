import { type EditorContent, editorContentOf, type RecipeContent } from "../../lib/api.ts"

const DRAFT_KEY_PREFIX = "rd-editor-draft:"

export const editorDraftKey = (recipeId: string | null): string =>
  `${DRAFT_KEY_PREFIX}${recipeId ?? "new"}`

interface StoredEditorDraft {
  readonly baseVersion: number | null
  readonly content: RecipeContent
}

const propOf = (obj: object, key: string): unknown =>
  key in obj ? Reflect.get(obj, key) : undefined

const isRecipeContent = (value: unknown): value is RecipeContent => {
  if (typeof value !== "object" || value === null) return false
  return (
    typeof propOf(value, "title") === "string" &&
    typeof propOf(value, "description") === "string" &&
    Array.isArray(propOf(value, "ingredients")) &&
    Array.isArray(propOf(value, "steps")) &&
    Array.isArray(propOf(value, "ingredientSections"))
  )
}

/**
 * Reads an unsaved editor draft from `localStorage` for `recipeId` (or `"new"`
 * before first save). Returns null when none exists or storage is unavailable.
 */
export const loadEditorDraft = (recipeId: string | null): EditorContent | null => {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(editorDraftKey(recipeId))
    if (raw === null) return null
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== "object" || parsed === null) return null
    const content = propOf(parsed, "content")
    if (!isRecipeContent(content)) return null
    return editorContentOf(content)
  } catch {
    return null
  }
}

/** Persists dirty editor form state on this device so reloads keep unsaved work. */
export const saveEditorDraft = (
  recipeId: string | null,
  baseVersion: number | null,
  content: EditorContent,
): void => {
  if (typeof window === "undefined") return
  try {
    const payload: StoredEditorDraft = { baseVersion, content }
    window.localStorage.setItem(editorDraftKey(recipeId), JSON.stringify(payload))
  } catch {
    // Ignore quota or storage unavailability errors.
  }
}

/** Clears the local unsaved draft once saved to the server or discarded. */
export const clearEditorDraft = (recipeId: string | null): void => {
  if (typeof window === "undefined") return
  try {
    window.localStorage.removeItem(editorDraftKey(recipeId))
  } catch {
    // Ignore storage unavailability errors.
  }
}
