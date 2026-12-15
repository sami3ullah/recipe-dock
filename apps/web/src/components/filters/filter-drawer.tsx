import {
  countActiveFilters,
  type AvailableFacetOptions,
  type FacetGroup,
  type FilterState,
  type QuickFilterChip,
} from "@recipe-dock/domain/recipe-filters"
import { SlidersHorizontalIcon, XIcon } from "@recipe-dock/ui/components/icons"

import { useEscapeKey, useScrollLock } from "../../hooks/use-viewport.ts"
import { DraggableSheet } from "./draggable-sheet.tsx"
import { EditQuickBarView, FilterAccordionView } from "./filter-drawer-content.tsx"

interface FilterDrawerProps {
  readonly open: boolean
  readonly isMobile: boolean
  readonly mode: "filter" | "customize"
  readonly onModeChange: (mode: "filter" | "customize") => void
  readonly onClose: () => void
  readonly filters: FilterState
  readonly availableOptions: AvailableFacetOptions
  readonly accessibleTags: ReadonlyArray<string>
  readonly totalMatches: number
  readonly pinned: ReadonlyArray<QuickFilterChip>
  readonly quickFilterError: string | null
  readonly onToggleFilter: (group: FacetGroup, value: string) => void
  readonly onClearAll: () => void
  readonly onTogglePin: (group: FacetGroup, value: string) => void
  readonly onMovePinned: (index: number, delta: -1 | 1) => void
  readonly onResetDefaults: () => void
}

export function FilterDrawer({
  open,
  isMobile,
  mode,
  onModeChange,
  onClose,
  filters,
  availableOptions,
  accessibleTags,
  totalMatches,
  pinned,
  quickFilterError,
  onToggleFilter,
  onClearAll,
  onTogglePin,
  onMovePinned,
  onResetDefaults,
}: FilterDrawerProps) {
  useScrollLock(!isMobile && open)
  useEscapeKey(open && !isMobile, onClose)

  const activeCount = countActiveFilters(filters)

  const drawerContent =
    mode === "filter" ? (
      <FilterAccordionView
        filters={filters}
        availableOptions={availableOptions}
        onToggleFilter={onToggleFilter}
      />
    ) : (
      <EditQuickBarView
        pinned={pinned}
        accessibleTags={accessibleTags}
        errorMessage={quickFilterError}
        onTogglePin={onTogglePin}
        onMovePinned={onMovePinned}
        onResetDefaults={onResetDefaults}
      />
    )

  const modeToggleBtn = (
    <button
      type="button"
      className="rf-mode-pill"
      data-active={mode === "customize" ? "true" : undefined}
      onClick={() => onModeChange(mode === "filter" ? "customize" : "filter")}
    >
      <SlidersHorizontalIcon className="size-3.5" aria-hidden="true" />
      <span>{mode === "filter" ? "Edit bar" : "Back to filters"}</span>
    </button>
  )

  const drawerFooter =
    mode === "filter" ? (
      <>
        <button
          type="button"
          className="rf-btn-secondary"
          disabled={activeCount === 0}
          onClick={onClearAll}
        >
          Clear all
        </button>
        <button type="button" className="rf-btn-primary" onClick={onClose}>
          Show {totalMatches} {totalMatches === 1 ? "recipe" : "recipes"}
        </button>
      </>
    ) : (
      <>
        <span className="rf-footer-hint">Saved to your Quick Bar</span>
        <button type="button" className="rf-btn-primary" onClick={() => onModeChange("filter")}>
          Done
        </button>
      </>
    )

  if (isMobile) {
    return (
      <DraggableSheet
        open={open}
        onClose={onClose}
        title={mode === "filter" ? "Filters" : "Edit Quick Bar"}
        subtitle="Drag down to close"
        headerRight={modeToggleBtn}
        footer={drawerFooter}
      >
        {drawerContent}
      </DraggableSheet>
    )
  }

  if (!open) return null

  return (
    <>
      <div className="rf-sheet-backdrop" aria-hidden="true" onClick={onClose} />
      <dialog open className="rf-drawer-panel" aria-label="Filters">
        <div className="rf-panel-header">
          <div>
            <h2 className="rf-panel-title">{mode === "filter" ? "Filters" : "Edit Quick Bar"}</h2>
            <p className="rf-panel-sub">
              {mode === "filter"
                ? "Match any within a group, all across groups"
                : "Choose and order your one-tap chips"}
            </p>
          </div>
          <div className="rf-sheet-header-right">
            {modeToggleBtn}
            <button type="button" className="rf-close-btn" aria-label="Close" onClick={onClose}>
              <XIcon className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="rf-panel-body">{drawerContent}</div>
        <div className="rf-panel-footer">{drawerFooter}</div>
      </dialog>
    </>
  )
}
