import {
  sharingProblem,
  type VisibilityNarrowing,
  visibilityNarrowing,
} from "@recipe-dock/domain/recipe-access"
import { Button } from "@recipe-dock/ui/components/button"
import { ChevronLeftIcon, XIcon } from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"

import {
  api,
  failureOf,
  myGroupsQuery,
  type Recipe,
  type RecipeContent,
  type RecipeDetail,
  type Visibility,
} from "../../lib/api.ts"
import { ConfirmSheet } from "../confirm-sheet.tsx"
import {
  emptyContent,
  type Problem,
  publishProblems,
  questionCount,
  type Screen,
  screenAfter,
  screenBefore,
  screenProblem,
  screens,
} from "./editor-model.ts"
import { RecipeMenu } from "../recipe-menu.tsx"
import { IngredientsScreen, type LinkTitles } from "./ingredients-screen.tsx"
import { NameScreen, PhotoScreen, ServingsScreen, TimeScreen } from "./question-screens.tsx"
import { ReviewScreen } from "./review-screen.tsx"
import { ShareItTooSheet } from "./share-it-too-sheet.tsx"
import { StepsScreen } from "./steps-screen.tsx"

const contentOf = ({
  title,
  description,
  yield: y,
  totalTime,
  ingredientSections,
  ingredients,
  steps,
}: Recipe): RecipeContent => ({
  title,
  description,
  yield: y,
  totalTime,
  ingredientSections,
  ingredients,
  steps,
})

/** A Draft may lack a Yield, but never carries a half-typed one. */
const savable = (content: RecipeContent): RecipeContent => {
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
}

const baseOf = ({ id, version, state, visibility, groupIds }: Recipe): Base => ({
  id,
  version,
  state,
  visibility,
  groupIds,
})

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

/**
 * The one-question-per-screen Recipe editor: Name, Servings, Time,
 * Ingredients, Steps, Photo and tags, then review. Continue is never greyed
 * out; a problem shows in red under its field only after Continue. The
 * Draft is saved on every Continue, Back and Close, against the version it
 * was loaded at.
 */
export const RecipeEditor = ({
  detail,
  screen,
}: {
  /** Null for a new Recipe, created on the first Continue. */
  readonly detail: RecipeDetail | null
  readonly screen: Screen
}) => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [content, setContent] = useState(() =>
    detail === null ? emptyContent() : contentOf(detail.recipe),
  )
  const [base, setBase] = useState<Base | null>(() =>
    detail === null ? null : baseOf(detail.recipe),
  )
  const [dirty, setDirty] = useState(false)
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
  const { data: myGroups } = useQuery(myGroupsQuery)
  const published = base?.state === "published"

  const change = (changes: Partial<RecipeContent>) => {
    const next = { ...content, ...changes }
    setContent(next)
    setDirty(true)
    setFailed(false)
    // A shown problem clears as soon as it is fixed.
    if (problem !== null) setProblem(screenProblem(screen, next))
    if (reviewProblems !== null) setReviewProblems(publishProblems(next))
  }

  const go = (to: Screen, id = base?.id) => {
    setProblem(null)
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
        setBase(next)
        setDirty(false)
        void queryClient.invalidateQueries({ queryKey: ["recipes"] })
        return next
      }
      if (!dirty) return base
      const saved = await api.recipes.save({
        params: { recipeId: base.id },
        payload: { baseVersion: base.version, content: savable(content) },
      })
      const next = baseOf(saved)
      setBase(next)
      setDirty(false)
      void queryClient.invalidateQueries({ queryKey: ["recipes"] })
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
    await queryClient.invalidateQueries({ queryKey: ["recipes"] })
    await queryClient.invalidateQueries({ queryKey: ["groups"] })
    void navigate({ to: "/recipes/$recipeId", params: { recipeId } })
  }

  /** After publishing: "share it too?" when some own Linked Recipes don't reach as far. */
  const finish = async (recipeId: string) => {
    const links = await api.recipes.linksToShare({ params: { recipeId } }).catch(() => [])
    if (links.length > 0) setToShare({ recipeId, links })
    else await openOverview(recipeId)
  }

  const commitPublish = () =>
    run(async () => {
      const shared = sharedTo(visibility, groupIds)
      const saved = await persist()
      if (saved === null) return
      // A Published Recipe's edit went live on save; only new sharing needs publishing.
      if (
        saved.state === "published" &&
        saved.visibility === visibility &&
        sameGroups(saved.groupIds, shared)
      ) {
        setNarrowing(null)
        await finish(saved.id)
        return
      }
      try {
        await api.recipes.publish({
          params: { recipeId: saved.id },
          payload: { baseVersion: saved.version, visibility, groupIds: shared },
        })
        setNarrowing(null)
        await finish(saved.id)
      } catch (error) {
        setNarrowing(null)
        const refused = failureOf<"recipes", "publish", "PublishChecksFailed">(
          error,
          "PublishChecksFailed",
        )
        const stale = failureOf<"recipes", "publish", "StaleRecipe">(error, "StaleRecipe")
        const outside = failureOf<"recipes", "publish", "NotInGroup">(error, "NotInGroup")
        if (refused !== undefined) setReviewProblems(publishProblems(content, refused.checklist))
        else if (stale !== undefined) setConflict(stale.latest)
        else if (outside !== undefined) {
          setGroupProblem("You're no longer in one of these groups")
          void queryClient.invalidateQueries({ queryKey: ["groups"] })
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
        body: "Everyone else will lose access at once, and it will be removed from Explore and Google. Likes and Comments stay with the recipe.",
      }
    }
    if (narrow.kind === "publicToGroup") {
      return {
        title: "Limit this recipe to Groups?",
        action: "Update sharing",
        body: "People outside your chosen groups will lose access at once, and it will be removed from Explore and Google. Likes and Comments stay with the recipe.",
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
      setContent(contentOf(conflict))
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
      : screen === "photo"
        ? "Skip for now"
        : "Continue"

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-20 bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-[640px] items-center gap-3 px-5">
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
          {base === null ? null : (
            <RecipeMenu
              recipe={{ ...base, title: content.title }}
              className="-mr-2"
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

      <main className="mx-auto flex w-full max-w-[640px] flex-1 flex-col gap-6 px-5 pt-4 pb-6">
        {screen === "review" ? null : (
          <p className="-mb-3 text-sm text-muted-foreground">
            {screen === "photo" ? "Last step" : `Step ${step} of ${questionCount}`}
          </p>
        )}
        {conflict === null ? null : (
          <div role="alert" className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
            <p className="font-medium">This Recipe was changed on another device.</p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => resolveConflict("latest")}>
                Load latest
              </Button>
              <Button type="button" variant="outline" onClick={() => resolveConflict("mine")}>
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
        {screen === "servings" ? <ServingsScreen {...screenProps} /> : null}
        {screen === "time" ? <TimeScreen {...screenProps} /> : null}
        {screen === "ingredients" ? (
          <IngredientsScreen
            {...screenProps}
            recipeId={base?.id ?? null}
            linkTitles={linkTitles}
            onLinkTitle={(id, title) => setLinkTitles((titles) => new Map(titles).set(id, title))}
          />
        ) : null}
        {screen === "steps" ? <StepsScreen {...screenProps} /> : null}
        {screen === "photo" ? <PhotoScreen /> : null}
        {screen === "review" ? (
          <ReviewScreen
            content={content}
            published={published}
            problems={reviewProblems ?? []}
            visibility={visibility}
            groupIds={groupIds}
            groupProblem={groupProblem}
            onVisibility={(chosen) => {
              setVisibility(chosen)
              setGroupProblem(null)
            }}
            onGroupIds={(chosen) => {
              setGroupIds(chosen)
              setGroupProblem(null)
            }}
            onGo={(to) => go(to)}
          />
        ) : null}
      </main>

      <footer className="sticky bottom-0 z-20 bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex w-full max-w-[640px] items-center gap-3 px-5 py-3">
          {screenBefore(screen) === null || (screen === "review" && published) ? null : (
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
      </footer>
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
    </div>
  )
}
