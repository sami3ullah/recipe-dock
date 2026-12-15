import {
  GROUP_LABELS,
  isFilterActive,
  type FacetGroup,
  type FilterState,
  type QuickFilterChip,
} from "@recipe-dock/domain/recipe-filters"
import { BookmarkIcon, XIcon } from "@recipe-dock/ui/components/icons"

interface QuickFilterBarProps {
  readonly filters: FilterState
  readonly pinned: ReadonlyArray<QuickFilterChip>
  readonly unpinnedActive: ReadonlyArray<QuickFilterChip>
  readonly activeCount: number
  readonly onToggleFilter: (group: FacetGroup, value: string) => void
  readonly onPinFilter: (group: FacetGroup, value: string) => void
  readonly onClearAll: () => void
}

export function QuickFilterBar({
  filters,
  pinned,
  unpinnedActive,
  activeCount,
  onToggleFilter,
  onPinFilter,
  onClearAll,
}: QuickFilterBarProps) {
  return (
    <section className="rf-rail-wrap" aria-label="Quick filters">
      <div className="rf-rail-scroll">
        {pinned.map((chip) => {
          const active = isFilterActive(filters, chip.group, chip.value)
          return (
            <button
              key={chip.id}
              type="button"
              className="rf-chip"
              data-active={active ? "true" : undefined}
              aria-pressed={active}
              onClick={() => onToggleFilter(chip.group, chip.value)}
            >
              {chip.label}
            </button>
          )
        })}

        {unpinnedActive.length > 0 && pinned.length > 0 ? (
          <span className="rf-rail-divider" aria-hidden="true" />
        ) : null}

        {unpinnedActive.map((chip) => (
          <span key={chip.id} className="rf-unpinned-pill">
            <span className="rf-chip--unpinned-kicker">{GROUP_LABELS[chip.group]}</span>
            <span>{chip.label}</span>
            <button
              type="button"
              className="rf-unpinned-action"
              title={`Save ${chip.label} to Quick Bar`}
              aria-label={`Save ${chip.label} to Quick Bar`}
              onClick={() => onPinFilter(chip.group, chip.value)}
            >
              <BookmarkIcon className="size-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="rf-unpinned-action"
              aria-label={`Remove ${chip.label}`}
              onClick={() => onToggleFilter(chip.group, chip.value)}
            >
              <XIcon className="size-3" aria-hidden="true" />
            </button>
          </span>
        ))}
      </div>

      {activeCount > 0 ? (
        <button type="button" className="rf-clear-link" onClick={onClearAll}>
          Clear all
        </button>
      ) : null}
    </section>
  )
}
