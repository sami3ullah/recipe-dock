import {
  chipId,
  DEFAULT_QUICK_FILTERS,
  makeChip,
  type FacetGroup,
  type QuickFilterChip,
} from "@recipe-dock/domain/recipe-filters"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useState } from "react"

import { api, quickFiltersQuery } from "../lib/api.ts"
import { isOnline, OFFLINE_WRITE_MESSAGE } from "../lib/online.ts"

export function useQuickFilters() {
  const queryClient = useQueryClient()
  const { data } = useQuery(quickFiltersQuery)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const pinned: ReadonlyArray<QuickFilterChip> = data?.items ?? DEFAULT_QUICK_FILTERS

  const saveMutation = useMutation({
    mutationFn: (next: ReadonlyArray<QuickFilterChip>) =>
      api.quickFilters.save({
        payload: { items: next.map((c) => ({ group: c.group, value: c.value })) },
      }),
    onMutate: (next) => {
      setErrorMessage(null)
      const previous = queryClient.getQueryData(quickFiltersQuery.queryKey)
      queryClient.setQueryData(quickFiltersQuery.queryKey, {
        items: [...next],
        customized: true,
      })
      return { previous }
    },
    onSuccess: (res) => {
      queryClient.setQueryData(quickFiltersQuery.queryKey, res)
    },
    onError: (_err, _next, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(quickFiltersQuery.queryKey, context.previous)
      }
      setErrorMessage("Could not save Quick Bar changes. Please try again.")
    },
  })

  const resetMutation = useMutation({
    mutationFn: () => api.quickFilters.reset(),
    onMutate: () => {
      setErrorMessage(null)
      const previous = queryClient.getQueryData(quickFiltersQuery.queryKey)
      queryClient.setQueryData(quickFiltersQuery.queryKey, {
        items: [...DEFAULT_QUICK_FILTERS],
        customized: false,
      })
      return { previous }
    },
    onSuccess: (res) => {
      queryClient.setQueryData(quickFiltersQuery.queryKey, res)
    },
    onError: (_err, _vars, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(quickFiltersQuery.queryKey, context.previous)
      }
      setErrorMessage("Could not reset Quick Bar defaults. Please try again.")
    },
  })

  const togglePin = useCallback(
    (group: FacetGroup, value: string) => {
      if (!isOnline()) {
        setErrorMessage(OFFLINE_WRITE_MESSAGE)
        return
      }
      const id = chipId(group, value)
      const exists = pinned.some((c) => c.id === id)
      const next = exists ? pinned.filter((c) => c.id !== id) : [...pinned, makeChip(group, value)]
      saveMutation.mutate(next)
    },
    [pinned, saveMutation],
  )

  const movePinned = useCallback(
    (index: number, delta: -1 | 1) => {
      if (!isOnline()) {
        setErrorMessage(OFFLINE_WRITE_MESSAGE)
        return
      }
      const nextIdx = index + delta
      if (nextIdx < 0 || nextIdx >= pinned.length) return
      const copy = [...pinned]
      const [item] = copy.splice(index, 1)
      if (!item) return
      copy.splice(nextIdx, 0, item)
      saveMutation.mutate(copy)
    },
    [pinned, saveMutation],
  )

  const resetDefaults = useCallback(() => {
    if (!isOnline()) {
      setErrorMessage(OFFLINE_WRITE_MESSAGE)
      return
    }
    resetMutation.mutate()
  }, [resetMutation])

  return {
    pinned,
    saving: saveMutation.isPending || resetMutation.isPending,
    errorMessage,
    togglePin,
    movePinned,
    resetDefaults,
  }
}
