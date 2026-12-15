import {
  chipId,
  chipLabel,
  countGroupActive,
  CUISINES,
  FACET_GROUPS,
  FOOD_CATEGORIES,
  GROUP_LABELS,
  isFilterActive,
  MEAL_TYPES,
  TIME_OPTIONS,
  type AvailableFacetOptions,
  type FacetGroup,
  type FilterState,
  type QuickFilterChip,
} from "@recipe-dock/domain/recipe-filters"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BookmarkIcon,
  ChevronDownIcon,
  RotateCcwIcon,
  XIcon,
} from "@recipe-dock/ui/components/icons"
import { useMemo, useState } from "react"

function getAllCuratedOptions(group: FacetGroup, accessibleTags: ReadonlyArray<string>) {
  if (group === "time") return TIME_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label }))
  if (group === "mealType") return MEAL_TYPES.map((v) => ({ value: v, label: v }))
  if (group === "cuisine") return CUISINES.map((v) => ({ value: v, label: v }))
  if (group === "foodCategory") return FOOD_CATEGORIES.map((v) => ({ value: v, label: v }))
  return accessibleTags.map((v) => ({ value: v, label: v }))
}

function getFilterViewOptions(group: FacetGroup, available: AvailableFacetOptions) {
  if (group === "time")
    return available.time.map((v) => ({ value: v, label: chipLabel("time", v) }))
  if (group === "mealType") return available.mealType.map((v) => ({ value: v, label: v }))
  if (group === "cuisine") return available.cuisine.map((v) => ({ value: v, label: v }))
  if (group === "foodCategory") return available.foodCategory.map((v) => ({ value: v, label: v }))
  return available.tag.map((v) => ({ value: v, label: v }))
}

export function FilterAccordionView({
  filters,
  availableOptions,
  onToggleFilter,
}: {
  readonly filters: FilterState
  readonly availableOptions: AvailableFacetOptions
  readonly onToggleFilter: (group: FacetGroup, value: string) => void
}) {
  const [openGroups, setOpenGroups] = useState<Record<FacetGroup, boolean>>({
    time: true,
    mealType: true,
    cuisine: true,
    foodCategory: false,
    tag: false,
  })

  return (
    <>
      {FACET_GROUPS.map((group) => {
        const options = getFilterViewOptions(group, availableOptions)
        const selectedCount = countGroupActive(filters, group)
        const isOpen = openGroups[group]
        return (
          <section key={group} className="rf-accordion">
            <button
              type="button"
              className="rf-accordion-trigger"
              aria-expanded={isOpen}
              onClick={() => setOpenGroups((prev) => ({ ...prev, [group]: !prev[group] }))}
            >
              <span className="rf-accordion-left">
                <span>{GROUP_LABELS[group]}</span>
                {selectedCount > 0 ? (
                  <span className="rf-accordion-pill">{selectedCount}</span>
                ) : null}
              </span>
              <span className="rf-accordion-chev" data-open={isOpen ? "true" : undefined}>
                <ChevronDownIcon className="size-4" aria-hidden="true" />
              </span>
            </button>

            {isOpen ? (
              <div className="rf-accordion-content">
                {options.length > 0 ? (
                  <div className="rf-option-grid">
                    {options.map((opt) => {
                      const selected = isFilterActive(filters, group, opt.value)
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          className="rf-option-pill"
                          data-selected={selected ? "true" : undefined}
                          aria-pressed={selected}
                          onClick={() => onToggleFilter(group, opt.value)}
                        >
                          <span>{opt.label}</span>
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <p className="rf-group-empty">No matching options</p>
                )}
              </div>
            ) : null}
          </section>
        )
      })}
    </>
  )
}

export function EditQuickBarView({
  pinned,
  accessibleTags,
  errorMessage,
  onTogglePin,
  onMovePinned,
  onResetDefaults,
}: {
  readonly pinned: ReadonlyArray<QuickFilterChip>
  readonly accessibleTags: ReadonlyArray<string>
  readonly errorMessage: string | null
  readonly onTogglePin: (group: FacetGroup, value: string) => void
  readonly onMovePinned: (index: number, delta: -1 | 1) => void
  readonly onResetDefaults: () => void
}) {
  const pinnedIds = useMemo(() => new Set(pinned.map((p) => p.id)), [pinned])

  return (
    <>
      {errorMessage ? (
        <p role="alert" className="mb-2 text-xs text-destructive">
          {errorMessage}
        </p>
      ) : null}

      <div className="rf-section-heading">
        <span>Quick Bar ({pinned.length})</span>
        <button type="button" className="rf-clear-link" onClick={onResetDefaults}>
          <RotateCcwIcon className="size-3" aria-hidden="true" /> Reset defaults
        </button>
      </div>

      <div className="rf-pinned-list">
        {pinned.map((chip, i) => (
          <div key={chip.id} className="rf-pinned-row">
            <div className="rf-pinned-info">
              <span className="rf-pinned-group">{GROUP_LABELS[chip.group]}</span>
              <span className="rf-pinned-name">{chip.label}</span>
            </div>
            <div className="rf-pinned-actions">
              <button
                type="button"
                className="rf-icon-btn"
                aria-label={`Move ${chip.label} up`}
                disabled={i === 0}
                onClick={() => onMovePinned(i, -1)}
              >
                <ArrowUpIcon className="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="rf-icon-btn"
                aria-label={`Move ${chip.label} down`}
                disabled={i === pinned.length - 1}
                onClick={() => onMovePinned(i, 1)}
              >
                <ArrowDownIcon className="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="rf-icon-btn"
                aria-label={`Remove ${chip.label}`}
                onClick={() => onTogglePin(chip.group, chip.value)}
              >
                <XIcon className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="rf-section-heading">
        <span>Tap to save or remove from Quick Bar</span>
      </div>

      {FACET_GROUPS.map((group) => {
        const allOptions = getAllCuratedOptions(group, accessibleTags)
        if (allOptions.length === 0) return null
        return (
          <div key={group} className="rf-edit-group">
            <div className="rf-group-micro-label">{GROUP_LABELS[group]}</div>
            <div className="rf-option-grid">
              {allOptions.map((opt) => {
                const isPinned = pinnedIds.has(chipId(group, opt.value))
                return (
                  <button
                    key={opt.value}
                    type="button"
                    className="rf-option-pill"
                    data-selected={isPinned ? "true" : undefined}
                    aria-pressed={isPinned}
                    onClick={() => onTogglePin(group, opt.value)}
                  >
                    <BookmarkIcon
                      className="size-3"
                      fill={isPinned ? "currentColor" : "none"}
                      aria-hidden="true"
                    />
                    <span>{opt.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
    </>
  )
}
