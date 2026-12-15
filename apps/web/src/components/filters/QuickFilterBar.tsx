import {
  GROUP_LABELS,
  isFilterActive,
  type FacetGroup,
  type FilterState,
  type QuickFilterChip,
} from "@dish-book/shared";
import { IconClose } from "../Icons";
import { IconBookmark } from "./FilterIcons";

interface QuickFilterBarProps {
  filters: FilterState;
  pinned: QuickFilterChip[];
  unpinnedActive: QuickFilterChip[];
  activeCount: number;
  onToggleFilter: (group: FacetGroup, value: string) => void;
  onPinFilter: (group: FacetGroup, value: string) => void;
  onClearAll: () => void;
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
          const active = isFilterActive(filters, chip.group, chip.value);
          return (
            <button
              key={chip.id}
              type="button"
              className="rf-chip db-pressable"
              data-active={active ? "true" : undefined}
              aria-pressed={active}
              onClick={() => onToggleFilter(chip.group, chip.value)}
            >
              {chip.label}
            </button>
          );
        })}

        {unpinnedActive.length > 0 && pinned.length > 0 && (
          <span className="rf-rail-divider" aria-hidden="true" />
        )}

        {unpinnedActive.map((chip) => (
          <span key={chip.id} className="rf-unpinned-pill">
            <span className="rf-chip--unpinned-kicker">{GROUP_LABELS[chip.group]}</span>
            <span>{chip.label}</span>
            <button
              type="button"
              className="rf-unpinned-action db-pressable"
              title={`Save ${chip.label} to Quick Bar`}
              aria-label={`Save ${chip.label} to Quick Bar`}
              onClick={() => onPinFilter(chip.group, chip.value)}
            >
              <IconBookmark size={12} />
            </button>
            <button
              type="button"
              className="rf-unpinned-action db-pressable"
              aria-label={`Remove ${chip.label}`}
              onClick={() => onToggleFilter(chip.group, chip.value)}
            >
              <IconClose size={11} />
            </button>
          </span>
        ))}
      </div>

      {activeCount > 0 && (
        <button type="button" className="rf-clear-link db-pressable" onClick={onClearAll}>
          Clear all
        </button>
      )}
    </section>
  );
}
