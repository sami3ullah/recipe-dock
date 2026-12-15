import type { AvailableFacetOptions, FilterState, RecipesListResponse } from "@dish-book/shared";
import { useEffect, useRef, useState } from "react";
import { fetchRecipes } from "../lib/api";

const EMPTY_AVAILABLE: AvailableFacetOptions = {
  time: [],
  mealType: [],
  cuisine: [],
  foodCategory: [],
  tag: [],
};

const INITIAL_DATA: RecipesListResponse = {
  items: [],
  total: 0,
  totalAccessible: 0,
  page: 1,
  pageSize: 24,
  totalPages: 0,
  availableOptions: EMPTY_AVAILABLE,
  accessibleTags: [],
};

export function useRecipesData(filters: FilterState, page: number) {
  const [data, setData] = useState<RecipesListResponse>(INITIAL_DATA);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const prevSearchRef = useRef(filters.search);

  useEffect(() => {
    const controller = new AbortController();
    const isSearchChange = prevSearchRef.current !== filters.search;
    prevSearchRef.current = filters.search;

    const delayMs = isSearchChange ? 150 : 0;

    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);

      fetchRecipes(filters, page, 24, controller.signal)
        .then((res) => {
          setData(res);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setError(err instanceof Error ? err.message : "Failed to load recipes");
          setLoading(false);
        });
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [filters, page]);

  return { data, loading, error };
}
