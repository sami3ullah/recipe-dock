/**
 * Device-only recent searches stored in localStorage. Wiped on sign-out by
 * `wipeDeviceData()` alongside all other Member device data.
 */
const STORAGE_KEY = "recipe-dock.recent-searches"
const MAX_RECENT = 8

export const readRecentSearches = (): ReadonlyArray<string> => {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw === null) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is string => typeof item === "string" && item.trim() !== "")
      .slice(0, MAX_RECENT)
  } catch {
    return []
  }
}

const writeRecentSearches = (items: ReadonlyArray<string>): ReadonlyArray<string> => {
  const next = items.slice(0, MAX_RECENT)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Storage full or unavailable: keep UI working in memory.
    }
  }
  return next
}

export const addRecentSearch = (query: string): ReadonlyArray<string> => {
  const trimmed = query.trim()
  if (trimmed === "") return readRecentSearches()
  const lower = trimmed.toLowerCase()
  const existing = readRecentSearches().filter((item) => item.toLowerCase() !== lower)
  return writeRecentSearches([trimmed, ...existing])
}

export const removeRecentSearch = (query: string): ReadonlyArray<string> => {
  const lower = query.trim().toLowerCase()
  const next = readRecentSearches().filter((item) => item.toLowerCase() !== lower)
  return writeRecentSearches(next)
}
