import {
  CUISINES,
  FACET_GROUPS,
  FOOD_CATEGORIES,
  GROUP_LABELS,
  MEAL_TYPES,
  TIME_OPTIONS,
  chipId,
  chipLabel,
  countActiveFilters,
  countGroupActive,
  isFilterActive,
  type AvailableFacetOptions,
  type FacetGroup,
  type FilterState,
  type QuickFilterChip,
} from "@dish-book/shared";
import { useEffect, useMemo, useState } from "react";
import { useScrollLock } from "../../hooks/useViewport";
import { IconClose } from "../Icons";
import { DraggableSheet } from "./DraggableSheet";
import {
  IconArrowDown,
  IconArrowUp,
  IconBookmark,
  IconChevronDown,
  IconRotateCcw,
  IconTune,
} from "./FilterIcons";

interface FilterDrawerProps {
  open: boolean;
  isMobile: boolean;
  mode: "filter" | "customize";
  onModeChange: (mode: "filter" | "customize") => void;
  onClose: () => void;
  filters: FilterState;
  availableOptions: AvailableFacetOptions;
  accessibleTags: string[];
  totalMatches: number;
  pinned: QuickFilterChip[];
  onToggleFilter: (group: FacetGroup, value: string) => void;
  onClearAll: () => void;
  onTogglePin: (group: FacetGroup, value: string) => void;
  onMovePinned: (index: number, delta: -1 | 1) => void;
  onResetDefaults: () => void;
}

function getAllCuratedOptions(group: FacetGroup, accessibleTags: string[]) {
  switch (group) {
    case "time":
      return TIME_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label }));
    case "mealType":
      return MEAL_TYPES.map((v) => ({ value: v, label: v }));
    case "cuisine":
      return CUISINES.map((v) => ({ value: v, label: v }));
    case "foodCategory":
      return FOOD_CATEGORIES.map((v) => ({ value: v, label: v }));
    case "tag":
      return accessibleTags.map((v) => ({ value: v, label: v }));
  }
}

function getFilterViewOptions(group: FacetGroup, available: AvailableFacetOptions) {
  switch (group) {
    case "time":
      return available.time.map((v) => ({ value: v, label: chipLabel("time", v) }));
    case "mealType":
      return available.mealType.map((v) => ({ value: v, label: v }));
    case "cuisine":
      return available.cuisine.map((v) => ({ value: v, label: v }));
    case "foodCategory":
      return available.foodCategory.map((v) => ({ value: v, label: v }));
    case "tag":
      return available.tag.map((v) => ({ value: v, label: v }));
  }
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
  onToggleFilter,
  onClearAll,
  onTogglePin,
  onMovePinned,
  onResetDefaults,
}: FilterDrawerProps) {
  const [openGroups, setOpenGroups] = useState<Record<FacetGroup, boolean>>({
    time: true,
    mealType: true,
    cuisine: true,
    foodCategory: false,
    tag: false,
  });

  useScrollLock(!isMobile && open);

  useEffect(() => {
    if (!open || isMobile) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, isMobile, onClose]);

  const activeCount = countActiveFilters(filters);
  const pinnedIds = useMemo(() => new Set(pinned.map((p) => p.id)), [pinned]);

  const drawerContent =
    mode === "filter" ? (
      <>
        {FACET_GROUPS.map((group) => {
          const options = getFilterViewOptions(group, availableOptions);
          const selectedCount = countGroupActive(filters, group);
          const isOpen = openGroups[group];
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
                  {selectedCount > 0 && <span className="rf-accordion-pill">{selectedCount}</span>}
                </span>
                <span className="rf-accordion-chev" data-open={isOpen ? "true" : undefined}>
                  <IconChevronDown size={15} />
                </span>
              </button>

              {isOpen && (
                <div className="rf-accordion-content">
                  {options.length > 0 ? (
                    <div className="rf-option-grid">
                      {options.map((opt) => {
                        const selected = isFilterActive(filters, group, opt.value);
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            className="rf-option-pill db-pressable"
                            data-selected={selected ? "true" : undefined}
                            aria-pressed={selected}
                            onClick={() => onToggleFilter(group, opt.value)}
                          >
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="rf-group-empty">No matching options</p>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </>
    ) : (
      <>
        <div className="rf-section-heading">
          <span>Quick Bar ({pinned.length})</span>
          <button type="button" className="rf-clear-link db-pressable" onClick={onResetDefaults}>
            <IconRotateCcw size={12} /> Reset defaults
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
                  className="rf-icon-btn db-pressable"
                  aria-label={`Move ${chip.label} up`}
                  disabled={i === 0}
                  onClick={() => onMovePinned(i, -1)}
                >
                  <IconArrowUp size={13} />
                </button>
                <button
                  type="button"
                  className="rf-icon-btn db-pressable"
                  aria-label={`Move ${chip.label} down`}
                  disabled={i === pinned.length - 1}
                  onClick={() => onMovePinned(i, 1)}
                >
                  <IconArrowDown size={13} />
                </button>
                <button
                  type="button"
                  className="rf-icon-btn db-pressable"
                  aria-label={`Remove ${chip.label}`}
                  onClick={() => onTogglePin(chip.group, chip.value)}
                >
                  <IconClose size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="rf-section-heading">
          <span>Tap to save or remove from Quick Bar</span>
        </div>

        {FACET_GROUPS.map((group) => {
          const allOptions = getAllCuratedOptions(group, accessibleTags);
          if (allOptions.length === 0) return null;
          return (
            <div key={group} className="rf-edit-group">
              <div className="rf-group-micro-label">{GROUP_LABELS[group]}</div>
              <div className="rf-option-grid">
                {allOptions.map((opt) => {
                  const isPinned = pinnedIds.has(chipId(group, opt.value));
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      className="rf-option-pill db-pressable"
                      data-selected={isPinned ? "true" : undefined}
                      aria-pressed={isPinned}
                      onClick={() => onTogglePin(group, opt.value)}
                    >
                      <IconBookmark size={12} filled={isPinned} />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </>
    );

  const modeToggleBtn = (
    <button
      type="button"
      className="rf-mode-pill db-pressable"
      data-active={mode === "customize" ? "true" : undefined}
      onClick={() => onModeChange(mode === "filter" ? "customize" : "filter")}
    >
      <IconTune size={13} />
      <span>{mode === "filter" ? "Edit bar" : "Back to filters"}</span>
    </button>
  );

  const drawerFooter =
    mode === "filter" ? (
      <>
        <button
          type="button"
          className="rf-btn-secondary db-pressable"
          disabled={activeCount === 0}
          onClick={onClearAll}
        >
          Clear all
        </button>
        <button type="button" className="rf-btn-primary db-pressable" onClick={onClose}>
          Show {totalMatches} {totalMatches === 1 ? "recipe" : "recipes"}
        </button>
      </>
    ) : (
      <>
        <span className="rf-footer-hint">Saved to your Quick Bar</span>
        <button
          type="button"
          className="rf-btn-primary db-pressable"
          onClick={() => onModeChange("filter")}
        >
          Done
        </button>
      </>
    );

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
    );
  }

  if (!open) return null;

  return (
    <>
      <button
        type="button"
        className="rf-sheet-backdrop"
        aria-label="Close Filters"
        onClick={onClose}
      />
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
            <button
              type="button"
              className="sheet-close db-pressable"
              aria-label="Close"
              onClick={onClose}
            >
              <IconClose size={15} />
            </button>
          </div>
        </div>

        <div className="rf-panel-body">{drawerContent}</div>
        <div className="rf-panel-footer">{drawerFooter}</div>
      </dialog>
    </>
  );
}
