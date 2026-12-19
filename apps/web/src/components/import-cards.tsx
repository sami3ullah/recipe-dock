import { Badge } from "@recipe-dock/ui/components/badge"
import { Button } from "@recipe-dock/ui/components/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@recipe-dock/ui/components/sheet"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"

import { api, type ImportView, myImportsQuery } from "../lib/api.ts"
import { queryKeys } from "../lib/query-keys.ts"

const POLL_ACTIVE_MS = 2500

const isMultiRecipeDone = (item: ImportView) =>
  item.status === "done" && (item.recipes?.length ?? item.recipeIds.length) > 1

const isVisibleCard = (item: ImportView) =>
  item.status === "queued" ||
  item.status === "running" ||
  item.status === "waiting_for_budget" ||
  item.status === "failed" ||
  item.status === "not_a_recipe" ||
  isMultiRecipeDone(item)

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
        if (updated === undefined || updated.status === "done") completed = true
      }
    }
    prevInFlightRef.current = currentInFlight
    if (completed) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.recipes.mine() })
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all })
    }
  }, [data, queryClient])

  return (data ?? []).filter(isVisibleCard)
}

const ImportCard = ({ item }: { readonly item: ImportView }) => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [listOpen, setListOpen] = useState(false)

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.imports.mine() })
    await queryClient.invalidateQueries({ queryKey: queryKeys.recipes.mine() })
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

  const multiRecipes = item.recipes ?? []
  const multiCount = multiRecipes.length > 0 ? multiRecipes.length : item.recipeIds.length

  const title =
    item.status === "done"
      ? `Found ${multiCount} recipes`
      : item.status === "queued" || item.status === "running"
        ? "Importing recipe..."
        : item.status === "waiting_for_budget"
          ? "Busy today, yours will be ready tomorrow morning"
          : item.status === "failed"
            ? "Couldn't read this recipe"
            : "This doesn't look like a recipe"

  const subtitle =
    item.status === "done"
      ? `${sourceLabel(item)} · Separate drafts sharing one original`
      : item.status === "queued"
        ? `${sourceLabel(item)} · Queued`
        : item.status === "running"
          ? `${sourceLabel(item)} · Reading in the background`
          : item.status === "waiting_for_budget"
            ? `${sourceLabel(item)} · Waiting for tomorrow's free reading budget`
            : item.status === "failed"
              ? `${sourceLabel(item)} · Try again or type it yourself with the original beside you.`
              : `${sourceLabel(item)} · We couldn't find a recipe here.`

  const badgeLabel =
    item.status === "done"
      ? "Ready"
      : item.status === "queued" || item.status === "running"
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

      {item.status === "done" ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" onClick={() => setListOpen(true)}>
              Review {multiCount} recipes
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
          <Sheet open={listOpen} onOpenChange={setListOpen}>
            <SheetContent
              side="bottom"
              showCloseButton={false}
              className="mx-auto max-w-xl rounded-t-3xl p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]"
            >
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                  <SheetTitle className="font-serif text-2xl">
                    Found {multiCount} recipes
                  </SheetTitle>
                  <SheetDescription>
                    Separate drafts sharing one original. Open any draft to check and publish it.
                  </SheetDescription>
                </div>
                <ul aria-label="Imported recipes" className="flex flex-col gap-2">
                  {multiRecipes.map((draft) => (
                    <li key={draft.id}>
                      <Link
                        to="/recipes/$recipeId/edit"
                        params={{ recipeId: draft.id }}
                        onClick={() => setListOpen(false)}
                        className="flex items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 hover:bg-muted"
                      >
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="font-serif text-lg">
                            {draft.title.trim() === "" ? "Untitled recipe" : draft.title}
                          </span>
                          {draft.openSpotCount > 0 ? (
                            <span className="inline-flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300">
                              <span
                                className="size-2 shrink-0 rounded-full bg-amber-500"
                                aria-hidden="true"
                              />
                              {draft.openSpotCount === 1
                                ? "1 spot to check"
                                : `${draft.openSpotCount} spots to check`}
                            </span>
                          ) : null}
                        </span>
                        <Badge variant="secondary">
                          {draft.state === "draft" ? "Draft" : "Published"}
                        </Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 rounded-full"
                  onClick={() => setListOpen(false)}
                >
                  Close
                </Button>
              </div>
            </SheetContent>
          </Sheet>
        </>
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
