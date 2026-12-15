import { Button } from "@recipe-dock/ui/components/button"
import { GlobeIcon, LockIcon, UsersIcon } from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import type { ReactNode } from "react"

import {
  type EditorContent,
  type MarkedSpot,
  myGroupsQuery,
  type Original,
  originalPhotoUrl,
  type Visibility,
} from "../../lib/api.ts"
import { timeText, yieldText } from "../../lib/recipe-text.ts"
import { IngredientLabel } from "../ingredient-label.tsx"
import { CoverPhoto, TagList } from "../recipe-view.tsx"
import { type Field, type Problem, type Screen, screenOf } from "./editor-model.ts"
import { FacetBadges } from "./facet-pickers.tsx"
import { MarkedSpotBadge } from "./marked-spot.tsx"
import { Question } from "./parts.tsx"

/** Which card shows a problem with each field, "in place". */
const cardOf: Record<Field, "top" | "ingredients" | "steps"> = {
  title: "top",
  description: "top",
  yield: "top",
  time: "top",
  ingredients: "ingredients",
  steps: "steps",
}

const Problems = ({
  problems,
  onFix,
}: {
  readonly problems: ReadonlyArray<Problem>
  readonly onFix: (field: Field) => void
}) =>
  problems.length === 0 ? null : (
    <ul className="flex flex-col gap-1">
      {problems.map(({ field, message }) => (
        <li key={`${field}:${message}`} className="flex items-baseline justify-between gap-3">
          <span className="text-sm text-destructive">{message}</span>
          <button
            type="button"
            aria-label={`Fix: ${message}`}
            onClick={() => onFix(field)}
            className="shrink-0 text-sm font-semibold text-brand-text underline-offset-4 hover:underline"
          >
            Fix
          </button>
        </li>
      ))}
    </ul>
  )

const Card = ({
  title,
  onEdit,
  children,
}: {
  readonly title: ReactNode
  readonly onEdit: () => void
  readonly children: ReactNode
}) => (
  <section className="flex flex-col gap-3 rounded-2xl border bg-card p-5">
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="font-serif text-xl">{title}</h2>
      <button
        type="button"
        onClick={onEdit}
        className="text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        Edit
      </button>
    </div>
    {children}
  </section>
)

const visibilityChoices: ReadonlyArray<{
  readonly value: Visibility
  readonly label: string
  readonly detail: string
  readonly Icon: typeof LockIcon
}> = [
  { value: "private", label: "Private", detail: "Only you", Icon: LockIcon },
  { value: "group", label: "Groups", detail: "Members of the groups you choose", Icon: UsersIcon },
  {
    value: "public",
    label: "Public",
    detail: "Every member. Can appear on Google with its name, photo and description.",
    Icon: GlobeIcon,
  },
]

/** The Member's Groups to share to: required for Group, optional for Public. */
const GroupChoices = ({
  visibility,
  groupIds,
  problem,
  onChange,
}: {
  readonly visibility: "group" | "public"
  readonly groupIds: ReadonlyArray<string>
  readonly problem: string | null
  readonly onChange: (groupIds: ReadonlyArray<string>) => void
}) => {
  const { data: groups, isPending } = useQuery(myGroupsQuery)
  const toggle = (id: string, on: boolean) =>
    onChange(on ? [...groupIds, id] : groupIds.filter((groupId) => groupId !== id))
  return (
    <fieldset className="flex flex-col gap-2 rounded-xl bg-sunken p-4">
      <legend className="float-left mb-1 font-medium">
        {visibility === "group" ? "Which groups?" : "Also show it on these group pages"}
      </legend>
      {isPending ? <p className="text-sm text-muted-foreground">Opening your groups...</p> : null}
      {groups?.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          You're not in any groups yet. Start one from the{" "}
          <Link to="/groups" className="font-medium underline underline-offset-4">
            Groups tab
          </Link>
          .
        </p>
      ) : null}
      {groups?.map((group) => (
        <label key={group.id} className="flex cursor-pointer items-center gap-3 py-1">
          <input
            type="checkbox"
            checked={groupIds.includes(group.id)}
            onChange={(event) => toggle(group.id, event.currentTarget.checked)}
            className="size-5 accent-primary"
          />
          {group.name}
        </label>
      ))}
      {problem === null ? null : <p className="text-sm text-destructive">{problem}</p>}
    </fieldset>
  )
}

export const WhoCanSeeIt = ({
  visibility,
  groupIds,
  groupProblem,
  moderatorHidden = false,
  onChange,
  onGroupIds,
}: {
  readonly visibility: Visibility
  readonly groupIds: ReadonlyArray<string>
  readonly groupProblem: string | null
  readonly moderatorHidden?: boolean
  readonly onChange: (visibility: Visibility) => void
  readonly onGroupIds: (groupIds: ReadonlyArray<string>) => void
}) => (
  <fieldset className="flex flex-col gap-3 rounded-2xl border bg-card p-5">
    <legend className="float-left mb-1 font-serif text-xl">Who can see it?</legend>
    <div className="flex flex-col divide-y">
      {visibilityChoices.map(({ value, label, detail, Icon }) => {
        const disabled = moderatorHidden && value === "public"
        return (
          <label
            key={value}
            className={cn(
              "flex items-center gap-3 py-3 has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
              disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
            )}
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sunken">
              <Icon className="size-5" aria-hidden="true" />
            </span>
            <span className="flex flex-1 flex-col">
              <span className="font-medium">{label}</span>
              <span className="text-sm text-muted-foreground">
                {disabled
                  ? "Hidden by a Moderator — cannot be made Public until restored."
                  : detail}
              </span>
            </span>
            <input
              type="radio"
              name="visibility"
              value={value}
              checked={visibility === value}
              disabled={disabled}
              onChange={() => onChange(value)}
              className="size-5 accent-primary"
            />
          </label>
        )
      })}
    </div>
    {visibility === "private" ? null : (
      <GroupChoices
        visibility={visibility}
        groupIds={groupIds}
        problem={groupProblem}
        onChange={onGroupIds}
      />
    )}
  </fieldset>
)

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const ImportStatusCard = ({
  original,
  markedSpots,
  onSeeOriginal,
  onCheckNext,
}: {
  readonly original: Original | null
  readonly markedSpots: ReadonlyArray<MarkedSpot>
  readonly onSeeOriginal?: (() => void) | undefined
  readonly onCheckNext?: (() => void) | undefined
}) => {
  const firstPhotoId = original?.kind === "photos" ? original.photoIds[0] : undefined
  const spotCount = markedSpots.length
  return (
    <section
      data-testid="import-status-card"
      aria-label="Import check status"
      className="flex items-center gap-3.5 rounded-2xl border bg-card p-4"
    >
      {original !== null && firstPhotoId !== undefined ? (
        <img
          src={originalPhotoUrl(original.id, firstPhotoId)}
          alt="Original recipe thumbnail"
          data-testid="import-status-thumbnail"
          className="size-16 shrink-0 rounded-xl border object-cover"
        />
      ) : (
        <div
          data-testid="import-status-thumbnail"
          aria-hidden="true"
          className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted/60 p-1.5 text-[9px] leading-tight text-muted-foreground"
        >
          <span className="line-clamp-4">{original?.text ?? "Original"}</span>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {spotCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-800 dark:text-amber-300">
              <span className="size-2 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
              {spotCount === 1 ? "1 spot left" : `${spotCount} spots left`}
            </span>
          ) : (
            <span className="text-sm font-medium text-foreground">All checked</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {spotCount > 0 && onCheckNext !== undefined ? (
            <Button type="button" size="sm" onClick={onCheckNext}>
              Check next
            </Button>
          ) : null}
          {original !== null && onSeeOriginal !== undefined ? (
            <Button type="button" variant="outline" size="sm" onClick={onSeeOriginal}>
              See your original
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  )
}

const emptySpots: ReadonlyArray<MarkedSpot> = []

export const ReviewScreen = ({
  content,
  recipeId,
  published,
  problems,
  markedSpots = emptySpots,
  original = null,
  onSeeOriginal,
  onCheckNext,
  onGo,
  children,
}: {
  readonly content: EditorContent
  readonly recipeId: string | null
  readonly published: boolean
  /** Failing Publish Checks, shown only after Publish was pressed. */
  readonly problems: ReadonlyArray<Problem>
  readonly markedSpots?: ReadonlyArray<MarkedSpot>
  readonly original?: Original | null
  readonly onSeeOriginal?: (() => void) | undefined
  readonly onCheckNext?: (() => void) | undefined
  readonly onGo: (screen: Screen) => void
  /** "Who can see it?", when it sits in this column (on a phone). */
  readonly children?: ReactNode
}) => {
  const tipCount =
    content.tips.filter(({ text }) => text.trim() !== "").length +
    content.steps.flatMap(({ tips }) => tips).filter(({ text }) => text.trim() !== "").length
  const at = (card: (typeof cardOf)[Field]) =>
    problems.filter(({ field }) => cardOf[field] === card)
  const fix = (field: Field) => onGo(screenOf[field])
  const meta = [yieldText(content.yield), timeText(content.totalTime)].filter((t) => t !== "")
  const hasTopSpot = markedSpots.some(
    (s) => s.field === "title" || s.field === "yield" || s.field === "totalTime",
  )
  const ingredientSpotIds = new Set(
    markedSpots.filter((s) => s.field === "ingredient" && s.partId !== null).map((s) => s.partId!),
  )
  const stepSpotIds = new Set(
    markedSpots.filter((s) => s.field === "step" && s.partId !== null).map((s) => s.partId!),
  )
  return (
    <>
      <Question>{published ? "Your recipe" : "Look it over"}</Question>
      {original !== null || markedSpots.length > 0 ? (
        <ImportStatusCard
          original={original}
          markedSpots={markedSpots}
          onSeeOriginal={onSeeOriginal}
          onCheckNext={onCheckNext}
        />
      ) : null}
      <Card
        title={content.title.trim() === "" ? "Untitled recipe" : content.title}
        onEdit={() => onGo("name")}
      >
        {hasTopSpot ? <MarkedSpotBadge /> : null}
        <CoverPhoto
          recipeId={recipeId}
          photoId={content.coverPhotoId}
          copy="large"
          className="aspect-[16/9] w-full rounded-xl"
        />
        {content.description.trim() === "" ? null : (
          <p className="text-muted-foreground">{content.description}</p>
        )}
        {meta.length === 0 ? null : <p className="text-sm">{meta.join(" · ")}</p>}
        <Problems problems={at("top")} onFix={fix} />
      </Card>
      <Card
        title={
          <>
            Ingredients{" "}
            <span className="text-base text-muted-foreground">{content.ingredients.length}</span>
          </>
        }
        onEdit={() => onGo("ingredients")}
      >
        {content.ingredients.length === 0 ? (
          <p className="text-muted-foreground">None yet</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {content.ingredients.map((ingredient) => (
              <li key={ingredient.id} className="flex flex-col gap-0.5">
                <span>
                  <IngredientLabel ingredient={ingredient} />
                  {ingredient.note === "" ? null : (
                    <span className="text-muted-foreground">, {ingredient.note}</span>
                  )}
                </span>
                {ingredientSpotIds.has(ingredient.id) ? <MarkedSpotBadge /> : null}
              </li>
            ))}
          </ul>
        )}
        <Problems problems={at("ingredients")} onFix={fix} />
      </Card>
      <Card
        title={
          <>
            Steps <span className="text-base text-muted-foreground">{content.steps.length}</span>
          </>
        }
        onEdit={() => onGo("steps")}
      >
        {content.steps.length === 0 ? (
          <p className="text-muted-foreground">None yet</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {content.steps.map((step, i) => (
              <li key={step.id} className="flex gap-3">
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground",
                  )}
                >
                  {i + 1}
                </span>
                <span className="flex flex-col gap-0.5">
                  <span>{step.text}</span>
                  {stepSpotIds.has(step.id) ? <MarkedSpotBadge /> : null}
                </span>
              </li>
            ))}
          </ol>
        )}
        <Problems problems={at("steps")} onFix={fix} />
      </Card>
      <Card title="Extras" onEdit={() => onGo("photo")}>
        <p className="text-sm text-muted-foreground">
          {[
            content.coverPhotoId === null ? "No cover photo" : "Cover photo",
            content.tags.length === 0 ? "no tags" : count(content.tags.length, "tag", "tags"),
            tipCount === 0 ? "no tips" : count(tipCount, "tip", "tips"),
          ].join(" · ")}
        </p>
        <FacetBadges
          cuisines={content.cuisines}
          mealTypes={content.mealTypes}
          foodCategories={content.foodCategories}
        />
        <TagList tags={content.tags} />
      </Card>
      {children}
    </>
  )
}
