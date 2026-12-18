import { ShieldAlertIcon } from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"
import type { ComponentProps } from "react"

import { legal } from "../../lib/legal.ts"
import { setScaledYield } from "../../lib/cook-state.ts"
import { RecipeIngredientsSection, RecipeTipsBlock } from "../recipe-body.tsx"
import { CoverPhoto, FacetList, TagList } from "../recipe-view.tsx"
import { YieldStepper } from "../yield-stepper.tsx"
import { MobileCookBar, MobileRecipeTabs } from "./mobile-recipe-tabs.tsx"
import { RecipeDetailHeader } from "./recipe-detail-header.tsx"
import { RecipeStepsSection } from "./recipe-steps-section.tsx"

/** Warning notice shown to a Recipe's owner when hidden by a Moderator. */
export const ModerationNotice = ({ reason }: { readonly reason: string | null }) => (
  <section
    aria-label="Moderation notice"
    className="flex items-start gap-3 rounded-2xl bg-warning-soft p-4 text-warning md:col-span-2"
  >
    <ShieldAlertIcon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
    <div className="flex flex-col gap-1 text-sm">
      <p className="font-medium">Hidden by a Moderator: {reason ?? "Policy violation"}</p>
      <p className="text-foreground/80">
        Only you can see this recipe. You can still edit it and share it privately or with Groups,
        but it cannot be made Public until a Moderator restores it. Questions? Write to{" "}
        <a
          href={`mailto:${legal.contactEmail}`}
          className="font-medium underline underline-offset-4"
        >
          {legal.contactEmail}
        </a>
        .
      </p>
    </div>
  </section>
)

/** Sticky desktop/tablet Ingredients card with capped CoverPhoto and YieldStepper above the fold. */
export const DesktopIngredientsCard = ({
  recipe,
  coverPhotoId,
  scaledCount,
  ingredientsProps,
}: {
  readonly recipe: ComponentProps<typeof RecipeIngredientsSection>["recipe"]
  readonly coverPhotoId: string | null
  readonly scaledCount: number | null
  readonly ingredientsProps: ComponentProps<typeof RecipeIngredientsSection>
}) => {
  const hasIngredients = recipe.ingredients.length > 0
  const yieldStepper =
    recipe.yield === null ? null : (
      <YieldStepper
        baseYield={recipe.yield}
        scaledCount={scaledCount}
        onChange={(next) => setScaledYield(recipe.id, next)}
      />
    )
  const hasBody = hasIngredients || yieldStepper !== null

  return (
    <aside className="sticky top-[84px] overflow-hidden rounded-2xl border border-border bg-card">
      <CoverPhoto
        recipeId={recipe.id}
        photoId={coverPhotoId}
        copy="large"
        alt="Cover photo"
        className={cn(
          "aspect-[16/10] max-h-48 w-full overflow-hidden object-cover lg:max-h-60",
          hasBody && "border-b border-border/70",
        )}
      />
      {hasBody ? (
        <div className="flex max-h-[calc(100dvh-18rem)] flex-col gap-3 overflow-y-auto overscroll-contain p-5">
          {hasIngredients ? (
            <RecipeIngredientsSection {...ingredientsProps} headerAddon={yieldStepper} />
          ) : (
            <>
              {yieldStepper}
              <p className="text-sm text-muted-foreground">No ingredients added yet.</p>
            </>
          )}
        </div>
      ) : null}
    </aside>
  )
}

/** Quiet hairline-separated categories & tags strip below Steps. */
export const RecipeMetadataStrip = ({
  mealTypes,
  cuisines,
  foodCategories,
  tags,
}: {
  readonly mealTypes: ReadonlyArray<string>
  readonly cuisines: ReadonlyArray<string>
  readonly foodCategories: ReadonlyArray<string>
  readonly tags: ReadonlyArray<string>
}) =>
  mealTypes.length === 0 &&
  cuisines.length === 0 &&
  foodCategories.length === 0 &&
  tags.length === 0 ? null : (
    <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-4">
      <FacetList mealTypes={mealTypes} cuisines={cuisines} foodCategories={foodCategories} />
      <TagList tags={tags} />
    </div>
  )

/** Mobile Heirloom layout: full-bleed 4:3 photo, header, segmented tabs, metadata, and Cook Bar. */
export const MobileRecipeLayout = ({
  recipe,
  coverPhotoId,
  ingredientsCount,
  stepsCount,
  scaledCount,
  canCook,
  resumeStep,
  onStartCookMode,
  headerProps,
  ingredientsProps,
  metadata,
  comments,
}: {
  readonly recipe: ComponentProps<typeof RecipeIngredientsSection>["recipe"]
  readonly coverPhotoId: string | null
  readonly ingredientsCount: number
  readonly stepsCount: number
  readonly scaledCount: number | null
  readonly canCook: boolean
  readonly resumeStep: number
  readonly onStartCookMode: ComponentProps<typeof MobileCookBar>["onStartCookMode"]
  readonly headerProps: Omit<ComponentProps<typeof RecipeDetailHeader>, "showCookActions">
  readonly ingredientsProps: ComponentProps<typeof RecipeIngredientsSection>
  readonly metadata: React.ReactNode
  readonly comments: React.ReactNode
}) => (
  <>
    <div className="-mx-4 -mt-4 overflow-hidden bg-sunken">
      <CoverPhoto
        recipeId={recipe.id}
        photoId={coverPhotoId}
        copy="large"
        alt="Cover photo"
        className="aspect-[4/3] w-full object-cover"
      />
    </div>
    <RecipeDetailHeader {...headerProps} showCookActions={false} />
    <RecipeTipsBlock recipe={recipe} />
    <MobileRecipeTabs
      ingredientsCount={ingredientsCount}
      stepsCount={stepsCount}
      ingredientsPanel={<RecipeIngredientsSection {...ingredientsProps} />}
      methodPanel={<RecipeStepsSection recipe={recipe} interactiveSteps />}
    />
    {metadata}
    {comments}
    <MobileCookBar
      baseYield={recipe.yield}
      scaledCount={scaledCount}
      onYieldChange={(next) => setScaledYield(recipe.id, next)}
      canCook={canCook}
      resumeStep={resumeStep}
      onStartCookMode={onStartCookMode}
    />
  </>
)
