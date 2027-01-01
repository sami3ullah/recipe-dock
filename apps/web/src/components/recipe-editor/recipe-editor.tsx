import {
  sharingProblem,
  type VisibilityNarrowing,
  visibilityNarrowing,
} from "@recipe-dock/domain/recipe-access"
import { Button } from "@recipe-dock/ui/components/button"
import { CheckIcon, ChevronLeftIcon, XIcon } from "@recipe-dock/ui/components/icons"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@recipe-dock/ui/components/sheet"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useEffect, useState, useSyncExternalStore } from "react"

import {
  api,
  type EditorContent,
  editorContentOf,
  failureOf,
  type MarkedSpot,
  myGroupsQuery,
  type Recipe,
  recipeQuery,
  type RecipeDetail,
  type Visibility,
} from "../../lib/api.ts"
import { queryKeys } from "../../lib/query-keys.ts"
import { timeText, yieldText } from "../../lib/recipe-text.ts"
import { ConfirmSheet } from "../confirm-sheet.tsx"
import {
  CoverPhoto,
  IngredientsSection,
  RecipeTipsSection,
  StepsSection,
  TagList,
} from "../recipe-view.tsx"
import {
  continueLabel,
  emptyContent,
  firstProblemBefore,
  type Problem,
  publishProblems,
  questionCount,
  type Screen,
  screenAfter,
  screenBefore,
  screenDone,
  screenProblem,
  screens,
} from "./editor-model.ts"
import { RecipeMenu } from "../recipe-menu.tsx"
import { SiteFooter } from "../site-footer.tsx"
import { clearEditorDraft, loadEditorDraft, saveEditorDraft } from "./draft-storage.ts"
import { FacetBadges } from "./facet-pickers.tsx"
import { IngredientsScreen, type LinkTitles } from "./ingredients-screen.tsx"
import { CheckFirstWalk, MarkedSpotBadge } from "./marked-spot.tsx"
import { OriginalPanel } from "./original-panel.tsx"
import { PhotoScreen } from "./photo-screen.tsx"
import { NameScreen, TimeScreen, YieldScreen } from "./question-screens.tsx"
import { ReviewScreen, WhoCanSeeIt } from "./review-screen.tsx"
import { ShareItTooSheet } from "./share-it-too-sheet.tsx"
import { StepsScreen } from "./steps-screen.tsx"

/** A Draft may lack a Yield, but never carries a half-typed one. */
const savable = (content: EditorContent): EditorContent => {
  const y = content.yield
  const validYield =
    y !== null && Number.isInteger(y.count) && y.count >= 1 && y.count <= 99 && y.noun.trim() !== ""
  return validYield ? content : { ...content, yield: null }
}

interface Base {
  readonly id: string
  readonly version: number
  readonly state: Recipe["state"]
  /** The Visibility it is published with, or kept for republishing. */
  readonly visibility: Recipe["visibility"]
  readonly groupIds: ReadonlyArray<string>
  readonly moderatorHiddenAt: number | null
  readonly importId: string | null
  readonly checkedAgainstOriginalAt: number | null
}

const baseOf = ({
  id,
  version,
  state,
  visibility,
  groupIds,
  moderatorHiddenAt,
  importId,
  checkedAgainstOriginalAt,
}: Recipe): Base => ({
  id,
  version,
  state,
  visibility,
  groupIds,
  moderatorHiddenAt,
  importId: importId ?? null,
  checkedAgainstOriginalAt: checkedAgainstOriginalAt ?? null,
})

const desktopQuery = "(min-width: 1024px)"

/** The desktop layout (rail, form, preview) from 1024 px. */
const useDesktop = () =>
  useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(desktopQuery)
      query.addEventListener("change", onChange)
      return () => query.removeEventListener("change", onChange)
    },
    () => window.matchMedia(desktopQuery).matches,
    () => false,
  )

const screenNames: Record<Screen, string> = {
  name: "Name",
  yield: "Yield",
  time: "Time",
  ingredients: "Ingredients",
  steps: "Steps",
  photo: "Photo and tags",
  review: "Look it over",
}

/** A segment per question; finished questions are filled. */
const Progress = ({ screen }: { readonly screen: Screen }) => {
  const at = screens.indexOf(screen)
  return (
    <div className="flex flex-1 gap-1.5" aria-hidden="true">
      {screens.slice(0, questionCount).map((s, i) => (
        <span
          key={s}
          className={cn("h-1.5 flex-1 rounded-full bg-muted", i < at && "bg-primary")}
        />
      ))}
    </div>
  )
}

const publishLabels: Record<Visibility, string> = {
  private: "Publish privately",
  group: "Publish to groups",
  public: "Publish publicly",
}

/** The Groups that go with a Visibility: none for Private. */
const sharedTo = (visibility: Visibility, groupIds: ReadonlyArray<string>) =>
  visibility === "private" ? [] : groupIds

const sameGroups = (a: ReadonlyArray<string>, b: ReadonlyArray<string>) =>
  a.length === b.length && a.every((id) => b.includes(id))

/** Desktop: every screen, ticked when done. Jumping ahead stops at the first problem. */
const Rail = ({
  screen,
  content,
  visited,
  onJump,
}: {
  readonly screen: Screen
  readonly content: EditorContent
  readonly visited: ReadonlySet<Screen>
  readonly onJump: (to: Screen) => void
}) => (
  <nav aria-label="Recipe screens" className="sticky top-20 flex flex-col gap-1 self-start">
    {screens.map((s, i) => {
      const done = screenDone(s, content, visited)
      return (
        <button
          key={s}
          type="button"
          aria-current={s === screen ? "step" : undefined}
          onClick={() => onJump(s)}
          className={cn(
            "flex h-11 items-center gap-3 rounded-xl px-3 text-left text-sm transition-colors hover:bg-muted",
            s === screen && "bg-card font-semibold shadow-sm hover:bg-card",
          )}
        >
          <span
            className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs",
              done && "border-primary bg-primary text-primary-foreground",
            )}
          >
            {done ? <CheckIcon className="size-3.5" aria-hidden="true" /> : i + 1}
          </span>
          {screenNames[s]}
          {done ? <span className="sr-only"> (done)</span> : null}
        </button>
      )
    })}
  </nav>
)

/** Desktop: the Recipe as it will read, updated as the Member types. */
const Preview = ({
  content,
  recipeId,
}: {
  readonly content: EditorContent
  readonly recipeId: string | null
}) => {
  const meta = [yieldText(content.yield), timeText(content.totalTime)].filter((t) => t !== "")
  return (
    <aside
      aria-label="Preview"
      className="sticky top-20 flex max-h-[calc(100dvh-6rem)] flex-col gap-4 self-start overflow-y-auto rounded-2xl border bg-card p-5 text-sm [&_h2]:text-xl"
    >
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Preview</p>
      <CoverPhoto
        recipeId={recipeId}
        photoId={content.coverPhotoId}
        copy="large"
        className="aspect-[4/3] w-full rounded-xl"
      />
      <div className="flex flex-col gap-1">
        <p className="font-serif text-2xl leading-tight">
          {content.title.trim() === "" ? "Untitled recipe" : content.title}
        </p>
        {content.description.trim() === "" ? null : (
          <p className="text-muted-foreground">{content.description}</p>
        )}
        {meta.length === 0 ? null : <p>{meta.join(" · ")}</p>}
      </div>
      <FacetBadges
        cuisines={content.cuisines}
        mealTypes={content.mealTypes}
        foodCategories={content.foodCategories}
      />
      <TagList tags={content.tags} />
      {content.ingredients.length === 0 ? null : <IngredientsSection content={content} />}
      <RecipeTipsSection content={content} />
      {content.steps.length === 0 ? null : <StepsSection content={content} />}
    </aside>
  )
}

const initialVisitedScreens = (
  detail: RecipeDetail | null,
  screen: Screen,
): ReadonlySet<Screen> => {
  if (detail?.recipe.state === "published") return new Set<Screen>(screens)
  if (detail !== null && (detail.recipe.importId ?? null) === null && screen === "review") {
    return new Set<Screen>(screens)
  }
  return new Set<Screen>([screen])
}

/** The one-question-per-screen Recipe editor: Name, Yield, Time,
 * Ingredients, Steps, Photo and tags, then review. Continue is never greyed
 * out; a problem shows in red under its field only after Continue. The
 * Draft is saved on every Continue, Back, jump and Close, against the
 * version it was loaded at.
 *
 * On desktop a rail of screens sits on the left and a live preview on the
 * right. The form, its bottom buttons and the composer share one column, so
 * they share one left and one right edge.
 */
export const RecipeEditor = ({
  detail,
  screen,
  explicitScreen = false,
}: {
  /** Null for a new Recipe, created on the first Continue. */
  readonly detail: RecipeDetail | null
  readonly screen: Screen
  /** True when the URL explicitly requested a screen (skips auto-opening Check first). */
  readonly explicitScreen?: boolean
}) => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const desktop = useDesktop()
  const [initialLocalDraft] = useState(() => loadEditorDraft(detail?.recipe.id ?? null))
  const [content, setContent] = useState(
    () => initialLocalDraft ?? (detail === null ? emptyContent() : editorContentOf(detail.recipe)),
  )
  const [base, setBase] = useState<Base | null>(() =>
    detail === null ? null : baseOf(detail.recipe),
  )
  const [markedSpots, setMarkedSpots] = useState<ReadonlyArray<MarkedSpot>>(
    () => detail?.recipe.markedSpots ?? [],
  )
  const [checkMode, setCheckMode] = useState<"intro" | "spot" | null>(() =>
    detail !== null &&
    detail.recipe.state === "draft" &&
    (detail.recipe.markedSpots?.length ?? 0) > 0 &&
    !explicitScreen
      ? "intro"
      : null,
  )
  const [confirmOriginalOpen, setConfirmOriginalOpen] = useState(false)
  const [dirty, setDirty] = useState(() => initialLocalDraft !== null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [reviewProblems, setReviewProblems] = useState<ReadonlyArray<Problem> | null>(null)
  const [visibility, setVisibility] = useState<Visibility>(detail?.suggestedVisibility ?? "private")
  const [groupIds, setGroupIds] = useState<ReadonlyArray<string>>(detail?.suggestedGroupIds ?? [])
  const [groupProblem, setGroupProblem] = useState<string | null>(null)
  const [conflict, setConflict] = useState<Recipe | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [linkTitles, setLinkTitles] = useState<LinkTitles>(
    () =>
      new Map(
        (detail?.linkedRecipes ?? []).flatMap(({ id, title }) =>
          title === null ? [] : [[id, title]],
        ),
      ),
  )
  const [toShare, setToShare] = useState<{
    readonly recipeId: string
    readonly links: ReadonlyArray<Recipe>
  } | null>(null)
  const [narrowing, setNarrowing] = useState<VisibilityNarrowing | null>(null)
  const [originalId, setOriginalId] = useState<string | null>(
    () => detail?.recipe.originalId ?? null,
  )
  const [sideTab, setSideTab] = useState<"original" | "preview">("original")
  const [visitedScreens, setVisitedScreens] = useState<ReadonlySet<Screen>>(() =>
    initialVisitedScreens(detail, screen),
  )
  if (!visitedScreens.has(screen)) {
    setVisitedScreens((prev) => (prev.has(screen) ? prev : new Set([...prev, screen])))
  }
  const { data: myGroups } = useQuery(myGroupsQuery)
  const published = base?.state === "published"

  // Keep unsaved changes on this device across reloads; clear once saved or discarded.
  useEffect(() => {
    const id = base?.id ?? null
    if (dirty) {
      saveEditorDraft(id, base?.version ?? null, content)
    } else {
      clearEditorDraft(id)
    }
  }, [dirty, content, base?.id, base?.version])

  const change = (changes: Partial<EditorContent>) => {
    const next = { ...content, ...changes }
    setContent(next)
    setDirty(true)
    setFailed(false)
    // A shown problem clears as soon as it is fixed.
    if (problem !== null) setProblem(screenProblem(screen, next))
    if (reviewProblems !== null) setReviewProblems(publishProblems(next))
  }

  const go = (to: Screen, id = base?.id, shown: Problem | null = null) => {
    setProblem(shown)
    setVisitedScreens((prev) => (prev.has(to) ? prev : new Set([...prev, to])))
    if (id === undefined) return
    void navigate({
      to: "/recipes/$recipeId/edit",
      params: { recipeId: id },
      search: { screen: to },
      replace: base === null,
    })
  }

  /** Saves what changed. Null when it couldn't, with the reason shown. */
  const persist = async (): Promise<Base | null> => {
    setFailed(false)
    try {
      if (base === null) {
        const created = await api.recipes.create({ payload: savable(content) })
        const next = baseOf(created)
        clearEditorDraft(null)
        clearEditorDraft(next.id)
        setBase(next)
        setDirty(false)
        void queryClient.invalidateQueries({ queryKey: queryKeys.recipes.all })
        return next
      }
      if (!dirty) return base
      const saved = await api.recipes.save({
        params: { recipeId: base.id },
        payload: { baseVersion: base.version, content: savable(content) },
      })
      const next = baseOf(saved)
      clearEditorDraft(next.id)
      setBase(next)
      setDirty(false)
      queryClient.setQueryData(recipeQuery(saved.id).queryKey, (prev) =>
        prev === undefined ? undefined : { ...prev, recipe: saved },
      )
      void queryClient.invalidateQueries({ queryKey: queryKeys.recipes.all })
      void queryClient.invalidateQueries({ queryKey: queryKeys.me.tags() })
      return next
    } catch (error) {
      const stale = failureOf<"recipes", "save", "StaleRecipe">(error, "StaleRecipe")
      const refused = failureOf<"recipes", "save", "PublishChecksFailed">(
        error,
        "PublishChecksFailed",
      )
      if (stale !== undefined) setConflict(stale.latest)
      else if (refused !== undefined) setReviewProblems(publishProblems(content, refused.checklist))
      else setFailed(true)
      return null
    }
  }

  const run = async (action: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    try {
      await action()
    } finally {
      setBusy(false)
    }
  }

  const next = () =>
    run(async () => {
      const found = screenProblem(screen, content)
      if (found !== null) {
        setProblem(found)
        return
      }
      const saved = await persist()
      if (saved !== null) go(screenAfter(screen), saved.id)
    })

  const back = () =>
    run(async () => {
      const before = screenBefore(screen)
      if (before === null) return
      if (base !== null && (await persist()) === null) return
      go(before)
    })

  /** The rail: back is always fine; ahead stops at the first earlier screen with a problem. */
  const jump = (to: Screen) =>
    run(async () => {
      if (to === screen) return
      const stop = firstProblemBefore(to, content)
      const target = stop === null ? to : stop.screen
      if (target === screen) {
        setProblem(stop?.problem ?? null)
        return
      }
      if (base === null && screenProblem("name", content) !== null) {
        setProblem(screenProblem("name", content))
        return
      }
      const saved = await persist()
      if (saved !== null) go(target, saved.id, stop?.problem ?? null)
    })

  const close = () =>
    run(async () => {
      if (base === null && !dirty) {
        void navigate({ to: "/recipes" })
        return
      }
      const saved = await persist()
      if (saved === null) return
      void navigate(
        saved.state === "published"
          ? { to: "/recipes/$recipeId", params: { recipeId: saved.id } }
          : { to: "/recipes" },
      )
    })

  const openOverview = async (recipeId: string) => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.recipes.all })
    await queryClient.invalidateQueries({ queryKey: queryKeys.groups.all })
    void navigate({ to: "/recipes/$recipeId", params: { recipeId } })
  }

  /** After publishing: "share it too?" when some own Linked Recipes don't reach as far. */
  const finish = async (recipeId: string) => {
    const links = await api.recipes.linksToShare({ params: { recipeId } }).catch(() => [])
    if (links.length > 0) setToShare({ recipeId, links })
    else await openOverview(recipeId)
  }

  const seeOriginal = () => {
    setSideTab("original")
    setConfirmOriginalOpen(false)
    window.requestAnimationFrame(() => {
      document.querySelector('[data-testid="original-panel"]')?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      })
    })
  }

  const handleLooksRight = async (spotId: string) => {
    if (base === null) return
    setBusy(true)
    setFailed(false)
    try {
      const updated = await api.recipes.resolveSpot({
        params: { recipeId: base.id, spotId },
      })
      setBase(baseOf(updated))
      setMarkedSpots(updated.markedSpots ?? [])
      void queryClient.invalidateQueries({ queryKey: queryKeys.recipes.all })
      void queryClient.invalidateQueries({ queryKey: queryKeys.imports.mine() })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const handleSaveSpotChange = async (spotId: string, changes: Partial<EditorContent>) => {
    if (base === null) return
    const nextContent = { ...content, ...changes }
    setContent(nextContent)
    setBusy(true)
    setFailed(false)
    try {
      const updated = await api.recipes.save({
        params: { recipeId: base.id },
        payload: {
          baseVersion: base.version,
          content: savable(nextContent),
          resolvedSpotIds: [spotId],
        },
      })
      setBase(baseOf(updated))
      clearEditorDraft(base.id)
      setDirty(false)
      setMarkedSpots(updated.markedSpots ?? [])
      void queryClient.invalidateQueries({ queryKey: queryKeys.recipes.all })
      void queryClient.invalidateQueries({ queryKey: queryKeys.imports.mine() })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const commitPublish = (confirmFirst = false) =>
    run(async () => {
      const shared = sharedTo(visibility, groupIds)
      let saved = await persist()
      if (saved === null) return
      if (confirmFirst && saved.checkedAgainstOriginalAt === null) {
        try {
          const confirmed = await api.recipes.confirmOriginal({
            params: { recipeId: saved.id },
          })
          saved = baseOf(confirmed)
          setBase(saved)
        } catch {
          setFailed(true)
          return
        }
      }
      // A Published Recipe's edit went live on save; only new sharing needs publishing.
      if (
        saved.state === "published" &&
        saved.visibility === visibility &&
        sameGroups(saved.groupIds, shared)
      ) {
        setNarrowing(null)
        setConfirmOriginalOpen(false)
        await finish(saved.id)
        return
      }
      try {
        await api.recipes.publish({
          params: { recipeId: saved.id },
          payload: { baseVersion: saved.version, visibility, groupIds: shared },
        })
        setNarrowing(null)
        setConfirmOriginalOpen(false)
        await finish(saved.id)
      } catch (error) {
        setNarrowing(null)
        setConfirmOriginalOpen(false)
        const refused = failureOf<"recipes", "publish", "PublishChecksFailed">(
          error,
          "PublishChecksFailed",
        )
        const stale = failureOf<"recipes", "publish", "StaleRecipe">(error, "StaleRecipe")
        const outside = failureOf<"recipes", "publish", "NotInGroup">(error, "NotInGroup")
        if (refused !== undefined) {
          const needsOriginal = refused.checklist.some(
            ({ check, passed }) => check === "original" && !passed,
          )
          const otherProblems = publishProblems(content, refused.checklist)
          if (otherProblems.length > 0) setReviewProblems(otherProblems)
          else if (needsOriginal) setConfirmOriginalOpen(true)
        } else if (stale !== undefined) setConflict(stale.latest)
        else if (outside !== undefined) {
          setGroupProblem("You're no longer in one of these groups")
          void queryClient.invalidateQueries({ queryKey: queryKeys.groups.all })
        } else setFailed(true)
      }
    })

  const publish = () => {
    const problems = publishProblems(content)
    const shared = sharedTo(visibility, groupIds)
    const sharing = sharingProblem(visibility, shared)
    setReviewProblems(problems)
    setGroupProblem(sharing)
    if (problems.length > 0 || sharing !== null) return
    // Publish Check 8: an unconfirmed imported Draft opens "Does it match your original?"
    if (base !== null && base.importId !== null && base.checkedAgainstOriginalAt === null) {
      setConfirmOriginalOpen(true)
      return
    }
    // Narrowing a Published Recipe's audience asks one confirm about who loses access.
    if (base !== null) {
      const narrowed = visibilityNarrowing(base, { visibility, groupIds: shared })
      if (narrowed !== null) {
        setNarrowing(narrowed)
        return
      }
    }
    void commitPublish()
  }

  const groupNames = (ids: ReadonlyArray<string>) => {
    const byId = new Map((myGroups ?? []).map((group) => [group.id, group.name]))
    const names = ids.map((id) => byId.get(id)).filter((name): name is string => name !== undefined)
    return names.length === 0 ? "those groups" : names.join(", ")
  }

  const narrowingCopy = (narrow: VisibilityNarrowing) => {
    if (narrow.kind === "publicToPrivate") {
      return {
        title: "Make this recipe Private?",
        action: "Make Private",
        body: "Everyone else will lose access at once, and it will be removed from the Public Feed and Google. Likes and Comments stay with the recipe.",
      }
    }
    if (narrow.kind === "publicToGroup") {
      return {
        title: "Limit this recipe to Groups?",
        action: "Update sharing",
        body: "People outside your chosen groups will lose access at once, and it will be removed from the Public Feed and Google. Likes and Comments stay with the recipe.",
      }
    }
    if (narrow.kind === "groupToPrivate") {
      return {
        title: "Make this recipe Private?",
        action: "Make Private",
        body: `Members of ${groupNames(narrow.removedGroupIds)} will lose access at once. Likes and Comments stay with the recipe.`,
      }
    }
    return {
      title: "Remove from groups?",
      action: "Update sharing",
      body: `Members of ${groupNames(narrow.removedGroupIds)} who aren't in another chosen group will lose access at once. Likes and Comments stay with the recipe.`,
    }
  }

  const resolveConflict = (choice: "latest" | "mine") => {
    if (conflict === null) return
    setBase(baseOf(conflict))
    if (choice === "latest") {
      clearEditorDraft(conflict.id)
      setContent(editorContentOf(conflict))
      setDirty(false)
    }
    setConflict(null)
  }

  const step = screens.indexOf(screen) + 1
  const screenProps = { content, change, problem }
  const primaryLabel =
    screen === "review"
      ? published
        ? dirty
          ? "Save changes"
          : "Done"
        : publishLabels[visibility]
      : continueLabel(screen, content)
  const whoCanSeeIt = (
    <WhoCanSeeIt
      visibility={visibility}
      groupIds={groupIds}
      groupProblem={groupProblem}
      moderatorHidden={base !== null && base.moderatorHiddenAt !== null}
      onChange={(chosen) => {
        setVisibility(chosen)
        setGroupProblem(null)
      }}
      onGroupIds={(chosen) => {
        setGroupIds(chosen)
        setGroupProblem(null)
      }}
    />
  )

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-20 bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-[640px] items-center gap-3 px-5 lg:max-w-[1360px] lg:px-8">
          {desktop ? (
            <Button
              type="button"
              variant="ghost"
              className="-ml-3 gap-1 text-base"
              onClick={() => void close()}
            >
              <ChevronLeftIcon className="size-5" />
              My Recipes
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                className="-ml-2 rounded-full"
                aria-label="Close"
                onClick={() => void close()}
              >
                <XIcon className="size-5" />
              </Button>
              <Progress screen={screen} />
            </>
          )}
          {base === null ? null : (
            <RecipeMenu
              recipe={{ ...base, title: content.title }}
              className={cn("-mr-2", desktop && "ml-auto")}
              onChange={(changed) => {
                // Unpublished or made Private: carry on from its new version and state.
                setBase(baseOf(changed))
                if (changed.visibility !== null) setVisibility(changed.visibility)
                setGroupIds(changed.groupIds)
              }}
            />
          )}
        </div>
      </header>

      <div className="mx-auto flex w-full flex-1 lg:grid lg:max-w-[1360px] lg:grid-cols-[200px_minmax(0,640px)_minmax(0,1fr)] lg:gap-10 lg:px-8">
        {desktop ? (
          <Rail
            screen={screen}
            content={content}
            visited={visitedScreens}
            onJump={(to) => void jump(to)}
          />
        ) : null}

        {/* One column for the form, its composer and its buttons: one left and one right edge. */}
        <div className="mx-auto flex w-full max-w-[640px] flex-col px-5 lg:px-0">
          <main className="flex flex-1 flex-col gap-6 pt-4 pb-6">
            {checkMode !== null ? (
              <CheckFirstWalk
                key={checkMode}
                spots={markedSpots}
                content={content}
                original={detail?.original ?? null}
                startAtSpot={checkMode === "spot"}
                busy={busy}
                onLooksRight={handleLooksRight}
                onSaveSpotChange={handleSaveSpotChange}
                onSeeOriginal={seeOriginal}
                onDone={() => {
                  setCheckMode(null)
                  if (screen !== "review") go("review")
                }}
              />
            ) : (
              <>
                {screen === "review" ? null : (
                  <div className="-mb-3 flex items-center justify-between gap-2">
                    <p className="text-sm text-muted-foreground">
                      {screen === "photo" ? "Last step" : `Step ${step} of ${questionCount}`}
                    </p>
                    {originalId !== null ? (
                      <button
                        type="button"
                        data-testid="editor-original-link"
                        onClick={seeOriginal}
                        className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                      >
                        Your original
                      </button>
                    ) : null}
                  </div>
                )}
                {screen !== "review" &&
                markedSpots.some(
                  (s) =>
                    (screen === "name" && s.field === "title") ||
                    (screen === "yield" && s.field === "yield") ||
                    (screen === "time" && s.field === "totalTime") ||
                    (screen === "ingredients" && s.field === "ingredient") ||
                    (screen === "steps" && (s.field === "step" || s.field === "tip")),
                ) ? (
                  <MarkedSpotBadge />
                ) : null}
                {conflict === null ? null : (
                  <div role="alert" className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
                    <p className="font-medium">This Recipe was changed on another device.</p>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => resolveConflict("latest")}
                      >
                        Load latest
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => resolveConflict("mine")}
                      >
                        Keep mine
                      </Button>
                    </div>
                  </div>
                )}
                {failed ? (
                  <p role="alert" className="text-sm text-destructive">
                    We couldn't save that. Please try again.
                  </p>
                ) : null}
                {screen === "name" ? <NameScreen {...screenProps} /> : null}
                {screen === "yield" ? <YieldScreen {...screenProps} /> : null}
                {screen === "time" ? <TimeScreen {...screenProps} /> : null}
                {screen === "ingredients" ? (
                  <IngredientsScreen
                    {...screenProps}
                    recipeId={base?.id ?? null}
                    linkTitles={linkTitles}
                    onLinkTitle={(id, title) =>
                      setLinkTitles((titles) => new Map(titles).set(id, title))
                    }
                  />
                ) : null}
                {screen === "steps" ? <StepsScreen {...screenProps} /> : null}
                {screen === "photo" ? (
                  <PhotoScreen {...screenProps} recipeId={base?.id ?? null} />
                ) : null}
                {screen === "review" ? (
                  <ReviewScreen
                    content={content}
                    recipeId={base?.id ?? null}
                    published={published}
                    problems={reviewProblems ?? []}
                    markedSpots={markedSpots}
                    original={originalId === null ? null : (detail?.original ?? null)}
                    onSeeOriginal={originalId === null ? undefined : seeOriginal}
                    onCheckNext={markedSpots.length > 0 ? () => setCheckMode("spot") : undefined}
                    onGo={(to) => go(to)}
                  >
                    {desktop ? null : whoCanSeeIt}
                  </ReviewScreen>
                ) : null}
              </>
            )}
            {!desktop && originalId !== null ? (
              <OriginalPanel originalId={originalId} onDeleted={() => setOriginalId(null)} />
            ) : null}
          </main>

          {checkMode !== null ? null : (
            <div className="sticky bottom-0 z-20 bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
              <div className="flex items-center gap-3 py-3">
                {desktop ||
                screenBefore(screen) === null ||
                (screen === "review" && published) ? null : (
                  <Button
                    type="button"
                    variant="outline"
                    className="size-14 shrink-0 rounded-full"
                    aria-label="Back"
                    onClick={() => void back()}
                  >
                    <ChevronLeftIcon className="size-6" />
                  </Button>
                )}
                <Button
                  type="button"
                  className="h-14 flex-1 rounded-full text-base"
                  aria-busy={busy || undefined}
                  onClick={() => void (screen === "review" ? publish() : next())}
                >
                  {primaryLabel}
                </Button>
              </div>
            </div>
          )}
        </div>

        {desktop ? (
          <div className="pt-4">
            {screen === "review" ? (
              <div className="sticky top-20 flex max-h-[calc(100dvh-6rem)] flex-col gap-4 overflow-y-auto">
                {whoCanSeeIt}
                {originalId !== null ? (
                  <OriginalPanel originalId={originalId} onDeleted={() => setOriginalId(null)} />
                ) : null}
              </div>
            ) : originalId !== null ? (
              <div className="sticky top-20 flex max-h-[calc(100dvh-6rem)] flex-col gap-3 overflow-y-auto">
                <div className="flex gap-1 rounded-xl border bg-card p-1">
                  <button
                    type="button"
                    onClick={() => setSideTab("original")}
                    className={cn(
                      "flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                      sideTab === "original"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Original
                  </button>
                  <button
                    type="button"
                    onClick={() => setSideTab("preview")}
                    className={cn(
                      "flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                      sideTab === "preview"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Preview
                  </button>
                </div>
                {sideTab === "original" ? (
                  <OriginalPanel originalId={originalId} onDeleted={() => setOriginalId(null)} />
                ) : (
                  <Preview content={content} recipeId={base?.id ?? null} />
                )}
              </div>
            ) : (
              <Preview content={content} recipeId={base?.id ?? null} />
            )}
          </div>
        ) : null}
      </div>
      <SiteFooter />
      {toShare === null ? null : (
        <ShareItTooSheet
          links={toShare.links}
          visibility={visibility}
          groupIds={sharedTo(visibility, groupIds)}
          onDone={() => void openOverview(toShare.recipeId)}
        />
      )}
      {narrowing === null ? null : (
        <ConfirmSheet
          open
          title={narrowingCopy(narrowing).title}
          action={narrowingCopy(narrowing).action}
          busy={busy}
          failed={failed}
          onConfirm={() => void commitPublish()}
          onClose={() => setNarrowing(null)}
        >
          <p>{narrowingCopy(narrowing).body}</p>
        </ConfirmSheet>
      )}
      <Sheet
        open={confirmOriginalOpen}
        onOpenChange={(isOpen) => (isOpen ? undefined : setConfirmOriginalOpen(false))}
      >
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="mx-auto max-w-xl rounded-t-3xl p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]"
        >
          <div className="flex flex-col gap-4">
            <SheetTitle className="font-serif text-2xl">Does it match your original?</SheetTitle>
            <SheetDescription render={<div />} className="flex flex-col gap-2 text-base">
              {markedSpots.length > 0 ? (
                <p>
                  There{" "}
                  {markedSpots.length === 1
                    ? "is 1 open spot"
                    : `are ${markedSpots.length} open spots`}{" "}
                  we weren't sure about. Check them first, or confirm that the recipe matches your
                  original before publishing.
                </p>
              ) : (
                <p>
                  This draft came from an import. Make sure the amounts, ingredients and steps match
                  your original before publishing.
                </p>
              )}
            </SheetDescription>
            {markedSpots.length > 0 ? (
              <Button
                type="button"
                variant="secondary"
                className="h-12 rounded-full text-base"
                onClick={() => {
                  setConfirmOriginalOpen(false)
                  setCheckMode("spot")
                }}
              >
                Check{" "}
                {markedSpots.length === 1 ? "1 open spot" : `${markedSpots.length} open spots`}{" "}
                first
              </Button>
            ) : null}
            <div className="flex flex-col gap-2 sm:flex-row-reverse">
              <Button
                type="button"
                className="h-12 flex-1 rounded-full text-base"
                aria-busy={busy || undefined}
                onClick={() => void commitPublish(true)}
              >
                Yes, publish
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-12 flex-1 rounded-full text-base"
                onClick={seeOriginal}
              >
                See my original
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
