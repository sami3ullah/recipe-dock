import { Button } from "@recipe-dock/ui/components/button"
import { PlayIcon, RotateCcwIcon } from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"
import { type KeyboardEvent, type MouseEvent, type ReactNode, useRef, useState } from "react"

import type { RecipeContent } from "../../lib/api.ts"
import { YieldStepper } from "../yield-stepper.tsx"

type TabId = "ingredients" | "method"
const tabOrder: ReadonlyArray<TabId> = ["ingredients", "method"]

const tabClass = (selected: boolean) =>
  cn(
    "flex h-9 items-center justify-center rounded-full px-3 text-sm font-medium transition-[transform,background-color,color] duration-[140ms] ease-[cubic-bezier(0.23,1,0.32,1)] outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100",
    selected
      ? "bg-card font-semibold text-foreground shadow-xs"
      : "text-muted-foreground hover:text-foreground",
  )

/**
 * Sticky mobile segmented control (`Ingredients (N)` / `Method (N)`)
 * implementing complete WAI-ARIA tablist/tab/tabpanel semantics with roving
 * tabIndex and arrow-key navigation.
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
  const ingredientsRef = useRef<HTMLButtonElement>(null)
  const methodRef = useRef<HTMLButtonElement>(null)

  if (ingredientsCount === 0 && stepsCount === 0) return null

  const focusTab = (tab: TabId) => {
    setActiveTab(tab)
    ;(tab === "ingredients" ? ingredientsRef : methodRef).current?.focus()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, current: TabId) => {
    const idx = tabOrder.indexOf(current)
    if (event.key === "ArrowRight") {
      event.preventDefault()
      focusTab(tabOrder[(idx + 1) % tabOrder.length] ?? "ingredients")
    } else if (event.key === "ArrowLeft") {
      event.preventDefault()
      focusTab(tabOrder[(idx - 1 + tabOrder.length) % tabOrder.length] ?? "ingredients")
    } else if (event.key === "Home") {
      event.preventDefault()
      focusTab("ingredients")
    } else if (event.key === "End") {
      event.preventDefault()
      focusTab("method")
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="sticky top-[calc(env(safe-area-inset-top)+3.5rem)] z-20 -mx-4 border-y border-border/80 bg-background/90 px-4 py-2 backdrop-blur-md">
        <div
          role="tablist"
          aria-label="Recipe sections"
          className="grid grid-cols-2 rounded-full bg-sunken p-1"
        >
          <button
            ref={ingredientsRef}
            id="recipe-tab-ingredients"
            type="button"
            role="tab"
            aria-selected={activeTab === "ingredients"}
            aria-controls="recipe-panel-ingredients"
            tabIndex={activeTab === "ingredients" ? 0 : -1}
            onClick={() => setActiveTab("ingredients")}
            onKeyDown={(event) => handleKeyDown(event, "ingredients")}
            className={tabClass(activeTab === "ingredients")}
          >
            Ingredients ({ingredientsCount})
          </button>
          <button
            ref={methodRef}
            id="recipe-tab-method"
            type="button"
            role="tab"
            aria-selected={activeTab === "method"}
            aria-controls="recipe-panel-method"
            tabIndex={activeTab === "method" ? 0 : -1}
            onClick={() => setActiveTab("method")}
            onKeyDown={(event) => handleKeyDown(event, "method")}
            className={tabClass(activeTab === "method")}
          >
            Method ({stepsCount})
          </button>
        </div>
      </div>

      <div
        id="recipe-panel-ingredients"
        role="tabpanel"
        aria-labelledby="recipe-tab-ingredients"
        hidden={activeTab !== "ingredients"}
        className="flex flex-col gap-6"
      >
        {ingredientsCount > 0 ? (
          ingredientsPanel
        ) : (
          <p className="text-sm text-muted-foreground">No ingredients added yet.</p>
        )}
      </div>

      <div
        id="recipe-panel-method"
        role="tabpanel"
        aria-labelledby="recipe-tab-method"
        hidden={activeTab !== "method"}
        className="flex flex-col gap-6"
      >
        {stepsCount > 0 ? (
          methodPanel
        ) : (
          <p className="text-sm text-muted-foreground">No steps added yet.</p>
        )}
      </div>
    </div>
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
