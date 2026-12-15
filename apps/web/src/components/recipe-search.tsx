import { suggestedTags } from "@recipe-dock/domain/recipe-tags"
import type { TotalTimeRange } from "@recipe-dock/domain/recipe-total-time"
import { Button } from "@recipe-dock/ui/components/button"
import {
  ClockIcon,
  SearchIcon,
  TagIcon,
  UserIcon,
  UtensilsIcon,
  XIcon,
} from "@recipe-dock/ui/components/icons"
import { Input } from "@recipe-dock/ui/components/input"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { type ReactNode, useEffect, useRef, useState } from "react"

import { type SearchResult, searchRecipesQuery, searchSuggestionsQuery } from "../lib/api.ts"
import { countryName } from "../lib/countries.ts"
import { useOnline } from "../lib/online.ts"
import { addRecentSearch, readRecentSearches, removeRecentSearch } from "../lib/recent-searches.ts"
import { timeText, yieldText } from "../lib/recipe-text.ts"
import { EmptyState } from "./empty-state.tsx"
import { MemberLink } from "./member-link.tsx"
import { CoverPhoto, TagList } from "./recipe-view.tsx"
import { TotalTimeChips } from "./total-time-chips.tsx"

/**
 * Shared content inside both the phone full-screen search and the desktop
 * dropdown: recent searches + up to two rows of suggested Tags when empty,
 * and "Search “…”" with count plus suggested Recipes, Tags, Ingredients and
 * people while typing.
 */
const SearchSuggestionsPanel = ({
  draft,
  groupId,
  totalTime,
  recent,
  onSubmit,
  onRemoveRecent,
  onNavigateRecipe,
}: {
  readonly draft: string
  readonly groupId?: string | null
  readonly totalTime: TotalTimeRange | null
  readonly recent: ReadonlyArray<string>
  readonly onSubmit: (query: string) => void
  readonly onRemoveRecent: (query: string) => void
  readonly onNavigateRecipe: () => void
}) => {
  const online = useOnline()
  const trimmed = draft.trim()
  const { data: suggestions, isFetching } = useQuery({
    ...searchSuggestionsQuery({ query: trimmed, groupId: groupId ?? null, totalTime }),
    enabled: online && trimmed !== "",
  })

  if (!online) {
    return <p className="px-2 py-3 text-sm text-muted-foreground">Search needs a connection</p>
  }

  if (trimmed === "") {
    return (
      <div className="flex flex-col gap-5">
        {recent.length > 0 ? (
          <section aria-label="Recent searches" className="flex flex-col gap-1.5">
            <h2 className="px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Recent searches
            </h2>
            <ul className="flex flex-col">
              {recent.map((term) => (
                <li key={term} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onSubmit(term)}
                    className="flex flex-1 cursor-pointer items-center gap-2.5 rounded-xl px-2 py-2 text-left text-sm hover:bg-muted"
                  >
                    <ClockIcon
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="truncate">{term}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${term} from recent searches`}
                    onClick={() => onRemoveRecent(term)}
                    className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <XIcon className="size-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-label="Suggested tags" className="flex flex-col gap-2">
          <h2 className="px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Suggested tags
          </h2>
          {/* Up to two rows of suggested Tags. */}
          <div className="flex max-h-[4.5rem] flex-wrap gap-1.5 overflow-hidden px-1">
            {suggestedTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onSubmit(tag)}
                className="cursor-pointer rounded-full border bg-background px-3 py-1 text-sm text-foreground hover:bg-muted"
              >
                {tag}
              </button>
            ))}
          </div>
        </section>
      </div>
    )
  }

  const count = suggestions?.count
  return (
    <div className="flex flex-col gap-4">
      <button
        type="button"
        onClick={() => onSubmit(trimmed)}
        className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-2.5 py-2.5 text-left font-medium hover:bg-muted"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <SearchIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate">Search “{trimmed}”</span>
        </span>
        {count !== undefined ? (
          <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
            {count}
          </span>
        ) : isFetching ? (
          <span className="shrink-0 text-xs text-muted-foreground">…</span>
        ) : null}
      </button>

      {suggestions && suggestions.recipes.length > 0 ? (
        <section aria-label="Suggested recipes" className="flex flex-col gap-1">
          <h2 className="px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Recipes
          </h2>
          <ul className="flex flex-col">
            {suggestions.recipes.map(({ recipe, author }) => (
              <li key={recipe.id}>
                <Link
                  to="/recipes/$recipeId"
                  params={{ recipeId: recipe.id }}
                  onClick={onNavigateRecipe}
                  className="flex items-center gap-2.5 rounded-xl px-2 py-2 hover:bg-muted"
                >
                  <CoverPhoto
                    recipeId={recipe.id}
                    photoId={recipe.coverPhotoId}
                    copy="small"
                    className="size-9 shrink-0 rounded-lg"
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-serif text-base">{recipe.title}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      by {author.displayName}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {suggestions && suggestions.tags.length > 0 ? (
        <section aria-label="Matching tags" className="flex flex-col gap-1.5">
          <h2 className="px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Tags
          </h2>
          <div className="flex flex-wrap gap-1.5 px-2">
            {suggestions.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onSubmit(tag)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-sm hover:bg-muted"
              >
                <TagIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                {tag}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {suggestions && suggestions.ingredients.length > 0 ? (
        <section aria-label="Matching ingredients" className="flex flex-col gap-1">
          <h2 className="px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Ingredients
          </h2>
          <ul className="flex flex-col">
            {suggestions.ingredients.map((ingredient) => (
              <li key={ingredient}>
                <button
                  type="button"
                  onClick={() => onSubmit(ingredient)}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-sm hover:bg-muted"
                >
                  <UtensilsIcon
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="truncate">{ingredient}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {suggestions && suggestions.people.length > 0 ? (
        <section aria-label="Matching people" className="flex flex-col gap-1">
          <h2 className="px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            People
          </h2>
          <ul className="flex flex-col">
            {suggestions.people.map((person) => (
              <li key={person.id}>
                <button
                  type="button"
                  onClick={() => onSubmit(person.displayName)}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-sm hover:bg-muted"
                >
                  <UserIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate">{person.displayName}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

/**
 * Search + Total Time chips toolbar shared by My Recipes, Favorites, Explore
 * and Group Pages.
 *
 * - Phone: search icon opens a full-screen search overlay; submitting returns
 *   to the list with the query as an editable pill; Total Time chips fit one row.
 * - Desktop: ~520 px search box with a matching-width dropdown and Total Time
 *   chips beside it.
 */
export const RecipeSearchToolbar = ({
  title,
  query,
  onQueryChange,
  totalTime,
  onTotalTimeChange,
  groupId = null,
}: {
  readonly title?: ReactNode
  readonly query: string
  readonly onQueryChange: (next: string) => void
  readonly totalTime: TotalTimeRange | null
  readonly onTotalTimeChange: (next: TotalTimeRange | null) => void
  readonly groupId?: string | null
}) => {
  const placeholder = groupId !== null ? "Search this Group" : "Search recipes"
  const [editingDraft, setEditingDraft] = useState<string | null>(null)
  const draft = editingDraft ?? query
  const [phoneOpen, setPhoneOpen] = useState(false)
  const [desktopOpen, setDesktopOpen] = useState(false)
  const [recent, setRecent] = useState<ReadonlyArray<string>>(() => readRecentSearches())
  const desktopRef = useRef<HTMLDivElement | null>(null)
  const phoneInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!phoneOpen) return
    phoneInputRef.current?.focus()
  }, [phoneOpen])

  useEffect(() => {
    if (!desktopOpen) return undefined
    const onPointerDown = (event: MouseEvent) => {
      if (
        desktopRef.current &&
        event.target instanceof Node &&
        !desktopRef.current.contains(event.target)
      ) {
        setDesktopOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDesktopOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [desktopOpen])

  const submit = (next: string) => {
    const trimmed = next.trim()
    if (trimmed === "") {
      onQueryChange("")
      setEditingDraft(null)
      setPhoneOpen(false)
      setDesktopOpen(false)
      return
    }
    setRecent(addRecentSearch(trimmed))
    onQueryChange(trimmed)
    setEditingDraft(null)
    setPhoneOpen(false)
    setDesktopOpen(false)
  }

  const clear = () => {
    onQueryChange("")
    setEditingDraft(null)
    setDesktopOpen(false)
  }

  const removeRecent = (term: string) => {
    setRecent(removeRecentSearch(term))
  }

  const openPhoneSearch = () => {
    setEditingDraft(query)
    setRecent(readRecentSearches())
    setPhoneOpen(true)
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Header row: title + phone search icon */}
      {title !== undefined ? (
        <div className="flex items-center justify-between gap-3">
          {title}
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={placeholder}
            onClick={openPhoneSearch}
            className="size-10 shrink-0 rounded-full md:hidden"
          >
            <SearchIcon className="size-5" aria-hidden="true" />
          </Button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 md:hidden">
          {query === "" ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openPhoneSearch}
              className="h-9 gap-2 rounded-full px-3.5 text-muted-foreground"
            >
              <SearchIcon className="size-4" aria-hidden="true" />
              {placeholder}
            </Button>
          ) : null}
        </div>
      )}

      {/* Phone active query pill (editable: tap text to edit, tap × to clear) */}
      {query !== "" ? (
        <div className="flex items-center md:hidden">
          <div className="inline-flex max-w-full items-center gap-1 rounded-full border border-primary/30 bg-blush/60 pl-3 pr-1.5 py-1 text-sm dark:bg-accent">
            <button
              type="button"
              onClick={openPhoneSearch}
              aria-label={`Edit search "${query}"`}
              className="flex min-w-0 cursor-pointer items-center gap-2 py-0.5 text-left font-medium"
            >
              <SearchIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate">{query}</span>
            </button>
            <button
              type="button"
              aria-label="Clear search"
              onClick={clear}
              className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <XIcon className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Phone Total Time chips (one row at 390 px) */}
      <div className="md:hidden">
        <TotalTimeChips value={totalTime} onChange={onTotalTimeChange} />
      </div>

      {/* Desktop: ~520 px search box with matching-width dropdown and chips beside it */}
      <div className="hidden md:flex md:flex-wrap md:items-center md:gap-3">
        <div ref={desktopRef} className="relative w-[520px] max-w-full shrink-0">
          <form
            onSubmit={(event) => {
              event.preventDefault()
              submit(draft)
            }}
            className="relative flex items-center"
          >
            <SearchIcon
              className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label={placeholder}
              placeholder={placeholder}
              value={draft}
              onFocus={() => {
                setRecent(readRecentSearches())
                setDesktopOpen(true)
              }}
              onChange={(event) => {
                setEditingDraft(event.currentTarget.value)
                setDesktopOpen(true)
              }}
              className="h-10 rounded-full pl-10 pr-9"
            />
            {draft !== "" ? (
              <button
                type="button"
                aria-label="Clear search input"
                onClick={clear}
                className="absolute right-2.5 flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <XIcon className="size-4" aria-hidden="true" />
              </button>
            ) : null}
          </form>

          {desktopOpen ? (
            <section
              aria-label="Search suggestions"
              className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-[70dvh] overflow-y-auto overscroll-contain rounded-2xl border bg-card p-3 shadow-lg"
            >
              <SearchSuggestionsPanel
                draft={draft}
                groupId={groupId}
                totalTime={totalTime}
                recent={recent}
                onSubmit={submit}
                onRemoveRecent={removeRecent}
                onNavigateRecipe={() => setDesktopOpen(false)}
              />
            </section>
          ) : null}
        </div>

        <TotalTimeChips value={totalTime} onChange={onTotalTimeChange} />
      </div>

      {/* Phone full-screen search overlay */}
      {phoneOpen ? (
        <dialog
          open
          aria-label={placeholder}
          className="fixed inset-0 z-50 m-0 flex size-full max-h-none max-w-none flex-col border-0 bg-background p-0 text-foreground md:hidden"
        >
          <div className="flex items-center gap-2 border-b px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3">
            <form
              onSubmit={(event) => {
                event.preventDefault()
                submit(draft)
              }}
              className="relative flex flex-1 items-center"
            >
              <SearchIcon
                className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                ref={phoneInputRef}
                type="search"
                aria-label={placeholder}
                placeholder={placeholder}
                value={draft}
                onChange={(event) => setEditingDraft(event.currentTarget.value)}
                className="h-10 rounded-full pl-9 pr-8"
              />
              {draft !== "" ? (
                <button
                  type="button"
                  aria-label="Clear search input"
                  onClick={() => setEditingDraft("")}
                  className="absolute right-2 flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <XIcon className="size-4" aria-hidden="true" />
                </button>
              ) : null}
            </form>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setEditingDraft(null)
                setPhoneOpen(false)
              }}
            >
              Cancel
            </Button>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-4 pb-[max(env(safe-area-inset-bottom,0px),1rem)]">
            <SearchSuggestionsPanel
              draft={draft}
              groupId={groupId}
              totalTime={totalTime}
              recent={recent}
              onSubmit={submit}
              onRemoveRecent={removeRecent}
              onNavigateRecipe={() => setPhoneOpen(false)}
            />
          </div>
        </dialog>
      ) : null}
    </div>
  )
}

const SearchResultCard = ({ entry }: { readonly entry: SearchResult }) => {
  const { recipe, author } = entry
  const meta = [yieldText(recipe.yield), timeText(recipe.totalTime)].filter((t) => t !== "")
  return (
    <article className="flex items-start gap-3 rounded-2xl border bg-card p-3 pr-4">
      <Link to="/recipes/$recipeId" params={{ recipeId: recipe.id }} className="shrink-0">
        <CoverPhoto
          recipeId={recipe.id}
          photoId={recipe.coverPhotoId}
          copy="small"
          className="size-16 rounded-xl"
        />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Link
          to="/recipes/$recipeId"
          params={{ recipeId: recipe.id }}
          className="font-serif text-xl underline-offset-4 hover:underline"
        >
          {recipe.title}
        </Link>
        {recipe.description === "" ? null : (
          <p className="line-clamp-2 text-sm text-muted-foreground">{recipe.description}</p>
        )}
        <p className="text-sm text-muted-foreground">
          by <MemberLink memberId={author.id}>{author.displayName}</MemberLink>
          {author.country === null ? null : ` · ${countryName(author.country)}`}
          {meta.length === 0 ? null : ` · ${meta.join(" · ")}`}
        </p>
        <TagList tags={recipe.tags} />
      </div>
    </article>
  )
}

/** Ranked search results in two columns on desktop, with "Results for “…”" and Clear search. */
export const SearchResultsView = ({
  query,
  groupId = null,
  totalTime,
  onClear,
}: {
  readonly query: string
  readonly groupId?: string | null
  readonly totalTime: TotalTimeRange | null
  readonly onClear: () => void
}) => {
  const online = useOnline()
  const { data, isPending, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useInfiniteQuery({
      ...searchRecipesQuery({ query, groupId, totalTime }),
      enabled: online,
    })
  const recipes = data?.pages.flatMap((page) => page.recipes)
  const totalCount = data?.pages[0]?.totalCount

  return (
    <section aria-label="Search results" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-serif text-xl md:text-2xl">
          Results for “{query}”
          {totalCount !== undefined ? (
            <span className="ml-2 font-sans text-sm font-normal text-muted-foreground">
              ({totalCount})
            </span>
          ) : null}
        </h2>
        <Button type="button" variant="ghost" size="sm" onClick={onClear}>
          Clear search
        </Button>
      </div>

      {!online ? (
        <EmptyState technique="wait" title="Search needs a connection">
          Connect to the internet to search recipes.
        </EmptyState>
      ) : (
        <>
          {isPending ? <p className="text-muted-foreground">Searching…</p> : null}
          {isError ? (
            <EmptyState technique="wait" title="Search didn't load.">
              Please try again in a moment.
            </EmptyState>
          ) : null}
          {recipes?.length === 0 ? (
            <EmptyState technique="bowl" title="No matching recipes.">
              Try another word or clear the Total Time chip.
            </EmptyState>
          ) : null}
          {recipes === undefined || recipes.length === 0 ? null : (
            <ul aria-label="Search results" className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {recipes.map((entry) => (
                <li key={entry.recipe.id}>
                  <SearchResultCard entry={entry} />
                </li>
              ))}
            </ul>
          )}
          {hasNextPage ? (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-10 self-center px-5"
              onClick={() => (isFetchingNextPage ? undefined : void fetchNextPage())}
            >
              Show more
            </Button>
          ) : null}
        </>
      )}
    </section>
  )
}
