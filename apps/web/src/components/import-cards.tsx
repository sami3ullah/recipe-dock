import { Badge } from "@recipe-dock/ui/components/badge"
import { Button } from "@recipe-dock/ui/components/button"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"

import { api, type ImportView, myImportsQuery } from "../lib/api.ts"

const POLL_ACTIVE_MS = 2500

const isVisibleCard = (item: ImportView) =>
  item.status === "queued" ||
  item.status === "running" ||
  item.status === "waiting_for_budget" ||
  item.status === "failed" ||
  item.status === "not_a_recipe"

const isInFlight = (item: ImportView) =>
  item.status === "queued" || item.status === "running" || item.status === "waiting_for_budget"

const sourceLabel = (item: ImportView) =>
  item.originalKind === "photos"
    ? item.photoCount === 1
      ? "1 photo"
      : `${item.photoCount} photos`
    : "Pasted text"

/** Polls active Imports and returns the cards to show at the top of My Recipes. */
export const useImportCards = () => {
  const queryClient = useQueryClient()
  const { data } = useQuery({
    ...myImportsQuery,
    refetchInterval: (query) => {
      const list = query.state.data
      if (list === undefined) return false
      return list.some(isInFlight) ? POLL_ACTIVE_MS : false
    },
  })

  const prevInFlightRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (data === undefined) return
    const currentInFlight = new Set(data.filter(isInFlight).map((i) => i.id))
    let completed = false
    for (const id of prevInFlightRef.current) {
      if (!currentInFlight.has(id)) {
        const updated = data.find((i) => i.id === id)
        if (updated?.status === "done") completed = true
      }
    }
    prevInFlightRef.current = currentInFlight
    if (completed) {
      void queryClient.invalidateQueries({ queryKey: ["recipes", "mine"] })
      void queryClient.invalidateQueries({ queryKey: ["notifications"] })
    }
  }, [data, queryClient])

  return (data ?? []).filter(isVisibleCard)
}

const ImportCard = ({ item }: { readonly item: ImportView }) => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["imports", "mine"] })
    await queryClient.invalidateQueries({ queryKey: ["recipes", "mine"] })
  }

  const runAction = async (fn: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    try {
      await fn()
    } finally {
      setBusy(false)
    }
  }

  const cancel = () =>
    runAction(async () => {
      await api.imports.cancel({ params: { importId: item.id } })
      await refresh()
    })

  const retry = () =>
    runAction(async () => {
      await api.imports.retry({ params: { importId: item.id } })
      await refresh()
    })

  const dismiss = () =>
    runAction(async () => {
      await api.imports.dismiss({ params: { importId: item.id } })
      await refresh()
    })

  const typeItMyself = () =>
    runAction(async () => {
      const draft = await api.imports.typeItMyself({ params: { importId: item.id } })
      await refresh()
      void navigate({
        to: "/recipes/$recipeId/edit",
        params: { recipeId: draft.id },
        search: { screen: "name" },
      })
    })

  const title =
    item.status === "queued" || item.status === "running"
      ? "Importing recipe..."
      : item.status === "waiting_for_budget"
        ? "Busy today, yours will be ready tomorrow morning"
        : item.status === "failed"
          ? "Couldn't read this recipe"
          : "This doesn't look like a recipe"

  const subtitle =
    item.status === "queued"
      ? `${sourceLabel(item)} · Queued`
      : item.status === "running"
        ? `${sourceLabel(item)} · Reading in the background`
        : item.status === "waiting_for_budget"
          ? `${sourceLabel(item)} · Waiting for tomorrow's free reading budget`
          : item.status === "failed"
            ? `${sourceLabel(item)} · Try again or type it yourself with the original beside you.`
            : `${sourceLabel(item)} · We couldn't find a recipe here.`

  const badgeLabel =
    item.status === "queued" || item.status === "running"
      ? "Importing"
      : item.status === "waiting_for_budget"
        ? "Waiting"
        : "Needs attention"

  return (
    <div
      data-testid="import-card"
      data-import-status={item.status}
      className="flex flex-col gap-3 rounded-2xl border bg-card p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-serif text-xl">{title}</span>
            <Badge variant={item.status === "failed" ? "destructive" : "secondary"}>
              {badgeLabel}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        {item.status === "queued" ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void cancel()}
          >
            Cancel
          </Button>
        ) : null}
      </div>

      {item.status === "failed" ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" disabled={busy} onClick={() => void retry()}>
            Try again
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void typeItMyself()}
          >
            Type it myself
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => void dismiss()}
          >
            Dismiss
          </Button>
        </div>
      ) : null}

      {item.status === "not_a_recipe" ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void typeItMyself()}
          >
            Type it myself
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => void dismiss()}
          >
            Dismiss
          </Button>
        </div>
      ) : null}
    </div>
  )
}

export const ImportCards = ({ items }: { readonly items: ReadonlyArray<ImportView> }) => {
  if (items.length === 0) return null
  return (
    <section aria-label="Imports in progress" className="flex flex-col gap-2">
      {items.map((item) => (
        <ImportCard key={item.id} item={item} />
      ))}
    </section>
  )
}
