/**
 * Pure retention policy for offline Recipe copies (#47, spec #32):
 * keeps the 20 most recently opened Recipes (oldest dropped first) plus their
 * direct Linked Recipes (not counted toward the 20-Recipe cap).
 */

export const OFFLINE_RECENT_RECIPE_LIMIT = 20

export interface OfflineRecipeEntry {
  readonly recipeId: string
  readonly openedAt: number
  readonly linkedRecipeIds: ReadonlyArray<string>
}

export const recordOpenedRecipe = (
  entries: ReadonlyArray<OfflineRecipeEntry>,
  next: OfflineRecipeEntry,
  limit = OFFLINE_RECENT_RECIPE_LIMIT,
): ReadonlyArray<OfflineRecipeEntry> => {
  const withoutExisting = entries.filter((entry) => entry.recipeId !== next.recipeId)
  return [next, ...withoutExisting]
    .toSorted((a, b) => b.openedAt - a.openedAt)
    .slice(0, Math.max(0, limit))
}

export const removeOfflineRecipe = (
  entries: ReadonlyArray<OfflineRecipeEntry>,
  recipeId: string,
): ReadonlyArray<OfflineRecipeEntry> =>
  entries
    .filter((entry) => entry.recipeId !== recipeId)
    .map((entry) => ({
      recipeId: entry.recipeId,
      openedAt: entry.openedAt,
      linkedRecipeIds: entry.linkedRecipeIds.filter((id) => id !== recipeId),
    }))

export const retainedOfflineRecipeIds = (
  entries: ReadonlyArray<OfflineRecipeEntry>,
): ReadonlySet<string> => {
  const ids = new Set<string>()
  for (const entry of entries) {
    ids.add(entry.recipeId)
    for (const linkedId of entry.linkedRecipeIds) {
      ids.add(linkedId)
    }
  }
  return ids
}
