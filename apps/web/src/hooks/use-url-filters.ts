import {
  parseFiltersFromSearchParams,
  serializeFiltersToSearchParams,
} from "@recipe-dock/domain/filter-url"
import { EMPTY_FILTERS, type FilterState } from "@recipe-dock/domain/recipe-filters"
import { useRouter } from "@tanstack/react-router"
import { useCallback, useEffect, useRef, useState } from "react"

function readPageFromSearch(search: string): number {
  const raw = new URLSearchParams(search).get("page")
  if (!raw) return 1
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1
}

function buildUrl(filters: FilterState, page: number): string {
  const params = serializeFiltersToSearchParams(filters)
  if (page > 1) params.set("page", String(page))
  const query = params.toString()
  return `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`
}

export function useUrlFilters() {
  const router = useRouter()
  const [filters, setFiltersState] = useState<FilterState>(() =>
    typeof window === "undefined"
      ? EMPTY_FILTERS
      : parseFiltersFromSearchParams(window.location.search),
  )
  const [page, setPageState] = useState<number>(() =>
    typeof window === "undefined" ? 1 : readPageFromSearch(window.location.search),
  )
  const filtersRef = useRef(filters)

  useEffect(() => {
    if (typeof window === "undefined") return undefined
    const syncFromWindow = () => {
      const nextFilters = parseFiltersFromSearchParams(window.location.search)
      filtersRef.current = nextFilters
      setFiltersState(nextFilters)
      setPageState(readPageFromSearch(window.location.search))
    }
    window.addEventListener("popstate", syncFromWindow)
    const unsubscribe = router.subscribe("onResolved", syncFromWindow)
    return () => {
      window.removeEventListener("popstate", syncFromWindow)
      unsubscribe()
    }
  }, [router])

  const updateFilters = useCallback(
    (
      updater: FilterState | ((prev: FilterState) => FilterState),
      options?: { readonly replace?: boolean },
    ) => {
      const next = typeof updater === "function" ? updater(filtersRef.current) : updater
      filtersRef.current = next
      setFiltersState(next)
      setPageState(1)

      if (typeof window !== "undefined") {
        const nextUrl = buildUrl(next, 1)
        if (options?.replace) {
          window.history.replaceState(null, "", nextUrl)
        } else {
          window.history.pushState(null, "", nextUrl)
        }
      }
    },
    [],
  )

  const setPage = useCallback((nextPage: number) => {
    const clamped = Math.max(1, nextPage)
    setPageState(clamped)
    if (typeof window !== "undefined") {
      const nextUrl = buildUrl(filtersRef.current, clamped)
      window.history.pushState(null, "", nextUrl)
    }
  }, [])

  return {
    filters,
    page,
    setFilters: updateFilters,
    setPage,
  }
}
