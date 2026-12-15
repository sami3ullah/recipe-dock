import {
  serializeFiltersToSearchParams,
  type FilterState,
  type QuickFilterInput,
  type QuickFiltersResponse,
  type RecipesListResponse,
} from "@dish-book/shared";

export async function fetchRecipes(
  filters: FilterState,
  page: number,
  pageSize = 24,
  signal?: AbortSignal,
): Promise<RecipesListResponse> {
  const params = serializeFiltersToSearchParams(filters);
  if (page > 1) params.set("page", String(page));
  if (pageSize !== 24) params.set("pageSize", String(pageSize));

  const query = params.toString();
  const res = await fetch(`/api/v1/recipes${query ? `?${query}` : ""}`, {
    credentials: "include",
    signal,
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch recipes (${res.status})`);
  }

  return (await res.json()) as RecipesListResponse;
}

export async function fetchQuickFilters(signal?: AbortSignal): Promise<QuickFiltersResponse> {
  const res = await fetch("/api/v1/quick-filters", {
    credentials: "include",
    signal,
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch quick filters (${res.status})`);
  }

  return (await res.json()) as QuickFiltersResponse;
}

export async function saveQuickFilters(items: QuickFilterInput[]): Promise<QuickFiltersResponse> {
  const res = await fetch("/api/v1/quick-filters", {
    method: "PUT",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ items }),
  });

  if (!res.ok) {
    throw new Error(`Failed to save quick filters (${res.status})`);
  }

  return (await res.json()) as QuickFiltersResponse;
}

export async function resetQuickFilters(): Promise<QuickFiltersResponse> {
  const res = await fetch("/api/v1/quick-filters", {
    method: "DELETE",
    credentials: "include",
  });

  if (!res.ok) {
    throw new Error(`Failed to reset quick filters (${res.status})`);
  }

  return (await res.json()) as QuickFiltersResponse;
}
