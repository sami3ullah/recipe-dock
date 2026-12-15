import {
  DEFAULT_QUICK_FILTERS,
  chipId,
  makeChip,
  type FacetGroup,
  type QuickFilterChip,
} from "@dish-book/shared";
import { useCallback, useEffect, useState } from "react";
import { fetchQuickFilters, resetQuickFilters, saveQuickFilters } from "../lib/api";

export function useQuickFilters() {
  const [pinned, setPinned] = useState<QuickFilterChip[]>([...DEFAULT_QUICK_FILTERS]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchQuickFilters(controller.signal)
      .then((res) => {
        setPinned(res.items);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        console.error("Failed to load quick filters:", err);
      });

    return () => controller.abort();
  }, []);

  const persist = useCallback((next: QuickFilterChip[]) => {
    setPinned(next);
    setSaving(true);
    saveQuickFilters(next.map((c) => ({ group: c.group, value: c.value })))
      .then((res) => {
        setPinned(res.items);
      })
      .catch((err: unknown) => {
        console.error("Failed to persist quick filters:", err);
      })
      .finally(() => {
        setSaving(false);
      });
  }, []);

  const togglePin = useCallback(
    (group: FacetGroup, value: string) => {
      const id = chipId(group, value);
      const exists = pinned.some((c) => c.id === id);
      const next = exists ? pinned.filter((c) => c.id !== id) : [...pinned, makeChip(group, value)];
      persist(next);
    },
    [pinned, persist],
  );

  const movePinned = useCallback(
    (index: number, delta: -1 | 1) => {
      const nextIdx = index + delta;
      if (nextIdx < 0 || nextIdx >= pinned.length) return;
      const copy = [...pinned];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, item);
      persist(copy);
    },
    [pinned, persist],
  );

  const resetDefaults = useCallback(() => {
    setPinned([...DEFAULT_QUICK_FILTERS]);
    setSaving(true);
    resetQuickFilters()
      .then((res) => {
        setPinned(res.items);
      })
      .catch((err: unknown) => {
        console.error("Failed to reset quick filters:", err);
      })
      .finally(() => {
        setSaving(false);
      });
  }, []);

  return {
    pinned,
    saving,
    togglePin,
    movePinned,
    resetDefaults,
  };
}
