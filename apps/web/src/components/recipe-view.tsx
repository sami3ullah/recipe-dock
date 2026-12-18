/**
 * How a Recipe reads: its Cover Photo (or a technique drawing), Ingredients,
 * Tips and Steps. Shared by the Recipe Overview and the editor's live
 * preview, so both show a Recipe the same way.
 */
import { Drawing, type Technique, techniques } from "@recipe-dock/ui/components/drawing"
import { LightbulbIcon, TriangleAlertIcon } from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useState } from "react"

import { coverPhotoUrl, type EditorContent, type Tip } from "../lib/api.ts"
import { useOnline } from "../lib/online.ts"
import { IngredientLabel } from "./ingredient-label.tsx"

type Ingredient = EditorContent["ingredients"][number]

/** A Recipe without a photo always gets the same drawing. */
const placeholderFor = (recipeId: string): Technique => {
  let hash = 0
  for (const char of recipeId) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 9973
  return techniques[hash % techniques.length] ?? "plate"
}

/**
 * The Cover Photo, or a calm technique drawing when there is none. `src`
 * overrides the stored photo (the editor's just-picked photo).
 */
export const CoverPhoto = ({
  recipeId,
  photoId,
  copy,
  src,
  alt = "",
  className,
}: {
  readonly recipeId: string | null
  readonly photoId: string | null
  readonly copy: "large" | "small"
  readonly src?: string | null
  /** Empty (decorative) where the Recipe's title is right beside it. */
  readonly alt?: string
  readonly className?: string
}) => {
  const online = useOnline()
  const [failed, setFailed] = useState<{ readonly url: string; readonly online: boolean } | null>(
    null,
  )
  const url =
    src ?? (recipeId === null || photoId === null ? null : coverPhotoUrl(recipeId, photoId, copy))
  const showPlaceholder =
    url === null ||
    (!online && src === undefined) ||
    (failed !== null && failed.url === url && failed.online === online)
  return showPlaceholder ? (
    <div
      data-testid="cover-placeholder"
      className={cn("flex items-center justify-center bg-sunken text-draw", className)}
    >
      <Drawing technique={placeholderFor(recipeId ?? "")} still className="h-3/5 max-h-32 w-auto" />
    </div>
  ) : (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed({ url, online })}
      className={cn("bg-sunken object-cover", className)}
    />
  )
}

const IngredientList = ({
  label,
  ingredients,
}: {
  readonly label: string
  readonly ingredients: ReadonlyArray<Ingredient>
}) => (
  <ul aria-label={label} className="flex flex-col divide-y">
    {ingredients.map((ingredient) => (
      <li key={ingredient.id} className="flex flex-col py-2.5">
        <span>
          <IngredientLabel ingredient={ingredient} />
          {ingredient.optional ? <span className="text-muted-foreground"> (optional)</span> : null}
        </span>
        {ingredient.note === "" ? null : (
          <small className="text-sm italic text-muted-foreground">{ingredient.note}</small>
        )}
      </li>
    ))}
  </ul>
)

/** Ingredients outside any Section first, then each Ingredient Section under its heading. */
export const IngredientsSection = ({ content }: { readonly content: EditorContent }) => {
  const loose = content.ingredients.filter(({ sectionId }) => sectionId === null)
  return (
    <section aria-labelledby="ingredients-heading" className="flex flex-col gap-2">
      <h2 id="ingredients-heading" className="font-serif text-2xl">
        Ingredients
      </h2>
      {loose.length === 0 ? null : <IngredientList label="Ingredients" ingredients={loose} />}
      {content.ingredientSections.map((section) => {
        const inSection = content.ingredients.filter(({ sectionId }) => sectionId === section.id)
        return inSection.length === 0 ? null : (
          <div key={section.id} className="flex flex-col gap-1 pt-2">
            <h3 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
              {section.name}
            </h3>
            <IngredientList label={section.name} ingredients={inSection} />
          </div>
        )
      })}
    </section>
  )
}

/** Tips and Warnings, Warnings first and in amber. Empty ones never show. */
export const TipNotes = ({
  tips,
  label,
}: {
  readonly tips: ReadonlyArray<Tip>
  readonly label: string
}) => {
  const shown = tips
    .filter(({ text }) => text.trim() !== "")
    .toSorted((a, b) => (a.kind === b.kind ? 0 : a.kind === "warning" ? -1 : 1))
  return shown.length === 0 ? null : (
    <ul aria-label={label} className="flex flex-col gap-1.5">
      {shown.map((tip) => (
        <li
          key={tip.id}
          className={cn(
            "flex items-start gap-2 rounded-xl px-3 py-2 text-sm",
            tip.kind === "warning" ? "bg-warning-soft text-warning" : "bg-sunken",
          )}
        >
          {tip.kind === "warning" ? (
            <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-label="Warning" />
          ) : (
            <LightbulbIcon
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              aria-label="Tip"
            />
          )}
          <span className={tip.kind === "warning" ? "font-medium" : undefined}>{tip.text}</span>
        </li>
      ))}
    </ul>
  )
}

/** Recipe Tips sit between the Ingredients and the Steps. */
export const RecipeTipsSection = ({ content }: { readonly content: EditorContent }) =>
  content.tips.some(({ text }) => text.trim() !== "") ? (
    <section aria-labelledby="tips-heading" className="flex flex-col gap-2">
      <h2 id="tips-heading" className="font-serif text-2xl">
        Tips
      </h2>
      <TipNotes tips={content.tips} label="Recipe tips" />
    </section>
  ) : null

/** Numbered Steps, each with its own Tips under it. */
export const StepsSection = ({ content }: { readonly content: EditorContent }) => (
  <section aria-labelledby="steps-heading" className="flex flex-col gap-3">
    <h2 id="steps-heading" className="font-serif text-2xl">
      Steps
    </h2>
    <ol aria-label="Steps" className="flex flex-col gap-5">
      {content.steps.map((step, i) => (
        <li key={step.id} className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="w-8 shrink-0 pt-0.5 font-serif text-2xl leading-none text-muted-foreground/75 tabular-nums"
          >
            {i + 1}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p className="font-serif text-lg leading-relaxed">{step.text}</p>
            <TipNotes tips={step.tips} label={`Tips for step ${i + 1}`} />
          </div>
        </li>
      ))}
    </ol>
  </section>
)

/** Curated Meal Types, Cuisines, and Food Categories as subtle chips. */
export const FacetList = ({
  mealTypes,
  cuisines,
  foodCategories,
}: {
  readonly mealTypes: ReadonlyArray<string>
  readonly cuisines: ReadonlyArray<string>
  readonly foodCategories: ReadonlyArray<string>
}) => {
  const facets = [...cuisines, ...mealTypes, ...foodCategories]
  return facets.length === 0 ? null : (
    <ul aria-label="Categories" className="flex flex-wrap gap-1.5">
      {facets.map((facet) => (
        <li
          key={facet}
          className="rounded-full border border-border/80 bg-sunken/70 px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
        >
          {facet}
        </li>
      ))}
    </ul>
  )
}

/** Tags as small chips. */
export const TagList = ({ tags }: { readonly tags: ReadonlyArray<string> }) =>
  tags.length === 0 ? null : (
    <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <li
          key={tag}
          className="rounded-full bg-sunken/60 px-2.5 py-0.5 text-xs text-muted-foreground"
        >
          #{tag}
        </li>
      ))}
    </ul>
  )
