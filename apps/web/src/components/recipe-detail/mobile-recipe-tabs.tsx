import { Button } from "@recipe-dock/ui/components/button"
import { PlayIcon, RotateCcwIcon } from "@recipe-dock/ui/components/icons"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@recipe-dock/ui/components/tabs"
import { type MouseEvent, type ReactNode, useState } from "react"

import type { RecipeContent } from "../../lib/api.ts"
import { YieldStepper } from "../yield-stepper.tsx"

type TabId = "ingredients" | "method"

const tabClass =
  "flex h-9 items-center justify-center rounded-full px-3 text-sm font-medium transition-[transform,background-color,color] duration-[140ms] ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 data-selected:font-semibold"

/**
 * Sticky mobile segmented control (`Ingredients (N)` / `Method (N)`)
 * built on `@recipe-dock/ui` Tabs with roving tabIndex and arrow-key navigation.
 */
export const MobileRecipeTabs = ({
  ingredientsCount,
  stepsCount,
  ingredientsPanel,
  methodPanel,
}: {
  readonly ingredientsCount: number
  readonly stepsCount: number
  readonly ingredientsPanel: ReactNode
  readonly methodPanel: ReactNode
}) => {
  const [activeTab, setActiveTab] = useState<TabId>(() =>
    ingredientsCount === 0 && stepsCount > 0 ? "method" : "ingredients",
  )

  if (ingredientsCount === 0 && stepsCount === 0) return null

  return (
    <Tabs
      id="recipe"
      value={activeTab}
      onValueChange={(next) => {
        if (next !== null) setActiveTab(next)
      }}
      className="gap-5"
    >
      <div className="sticky top-[calc(env(safe-area-inset-top)+3.5rem)] z-20 -mx-4 border-y border-border/80 bg-background/90 px-4 py-2 backdrop-blur-md">
        <TabsList
          aria-label="Recipe sections"
          className="grid w-full grid-cols-2 rounded-full bg-sunken p-1"
        >
          <TabsTab value="ingredients" className={tabClass}>
            Ingredients ({ingredientsCount})
          </TabsTab>
          <TabsTab value="method" className={tabClass}>
            Method ({stepsCount})
          </TabsTab>
        </TabsList>
      </div>

      <TabsPanel value="ingredients" keepMounted className="flex flex-col gap-6">
        {ingredientsCount > 0 ? (
          ingredientsPanel
        ) : (
          <p className="text-sm text-muted-foreground">No ingredients added yet.</p>
        )}
      </TabsPanel>

      <TabsPanel value="method" keepMounted className="flex flex-col gap-6">
        {stepsCount > 0 ? (
          methodPanel
        ) : (
          <p className="text-sm text-muted-foreground">No steps added yet.</p>
        )}
      </TabsPanel>
    </Tabs>
  )
}

/**
 * Sticky mobile bottom Cook Bar pairing YieldStepper (when recipe has yield)
 * with the terracotta Start cooking / Carry on from Step N CTA.
 */
export const MobileCookBar = ({
  baseYield,
  scaledCount,
  onYieldChange,
  canCook,
  resumeStep,
  onStartCookMode,
}: {
  readonly baseYield: RecipeContent["yield"]
  readonly scaledCount: number | null
  readonly onYieldChange: (next: number | null) => void
  readonly canCook: boolean
  readonly resumeStep: number
  readonly onStartCookMode: (event: MouseEvent<HTMLElement>, restart?: boolean) => void
}) => {
  if (!canCook && baseYield === null) return null
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border/80 bg-background/92 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur-md">
      <div className="mx-auto flex max-w-xl flex-wrap items-center gap-2.5">
        {baseYield !== null ? (
          <YieldStepper baseYield={baseYield} scaledCount={scaledCount} onChange={onYieldChange} />
        ) : null}

        {canCook ? (
          <div className="flex min-w-[10.5rem] flex-1 items-center gap-2">
            <Button
              type="button"
              size="lg"
              onClick={(e) => onStartCookMode(e, false)}
              className="h-10 flex-1 gap-2 rounded-full px-4 text-sm font-semibold"
            >
              <PlayIcon className="size-4 fill-current" aria-hidden="true" />
              {resumeStep > 0 ? `Carry on from Step ${resumeStep}` : "Start cooking"}
            </Button>
            {resumeStep > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={(e) => onStartCookMode(e, true)}
                className="h-10 gap-1.5 rounded-full px-3 text-xs font-semibold"
              >
                <RotateCcwIcon className="size-3.5" aria-hidden="true" />
                Start over
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
