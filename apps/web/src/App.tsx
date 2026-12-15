import {
  EMPTY_FILTERS,
  countActiveFilters,
  getActiveFilterChips,
  toggleFilter,
  type FacetGroup,
} from "@dish-book/shared";
import { useMemo, useState } from "react";
import { AddRecipeMenu } from "./components/AddRecipeMenu";
import { IconCheck } from "./components/Icons";
import { ImportRecipeSheet, type ImportSubmission } from "./components/ImportRecipeSheet";
import { FilterDrawer } from "./components/filters/FilterDrawer";
import { QuickFilterBar } from "./components/filters/QuickFilterBar";
import { RecipeFeed } from "./components/filters/RecipeFeed";
import { SearchFilterBar } from "./components/filters/SearchFilterBar";
import { useQuickFilters } from "./hooks/useQuickFilters";
import { useRecipesData } from "./hooks/useRecipesData";
import { useUrlFilters } from "./hooks/useUrlFilters";
import { useIsMobile } from "./hooks/useViewport";
import "./styles/recipe-filters.css";

function extractTitleFromText(raw: string): string {
  const firstLine = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  if (!firstLine) return "Imported Recipe";
  return firstLine.length > 52 ? `${firstLine.slice(0, 52)}…` : firstLine;
}

function App() {
  const isMobile = useIsMobile(768);
  const { filters, page, setFilters, setPage } = useUrlFilters();
  const { data, loading, error } = useRecipesData(filters, page);
  const { pinned, togglePin, movePinned, resetDefaults } = useQuickFilters();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<"filter" | "customize">("filter");
  const [menuOpen, setMenuOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const activeCount = countActiveFilters(filters);
  const pinnedIds = useMemo(() => new Set(pinned.map((p) => p.id)), [pinned]);
  const unpinnedActive = useMemo(
    () => getActiveFilterChips(filters).filter((c) => !pinnedIds.has(c.id)),
    [filters, pinnedIds],
  );

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 3000);
  };

  const handleToggleFilter = (group: FacetGroup, value: string) => {
    setFilters((prev) => toggleFilter(prev, group, value));
  };

  const handleClearFilters = () => {
    setFilters((prev) => ({ ...EMPTY_FILTERS, search: prev.search }));
  };

  const handleClearAllIncludingSearch = () => {
    setFilters(EMPTY_FILTERS);
  };

  const handleImportSubmit = (submission: ImportSubmission) => {
    const title =
      submission.kind === "photos"
        ? `Imported Recipe (${submission.files.length} ${submission.files.length === 1 ? "page" : "pages"})`
        : extractTitleFromText(submission.text);
    showToast(`Importing “${title}” as an English Draft`);
  };

  return (
    <div className="rf-shell">
      {toast && (
        <output className="db-toast" aria-live="polite">
          <span className="db-toast-icon">
            <IconCheck size={16} />
          </span>
          <span>{toast}</span>
        </output>
      )}

      <header className="rf-header">
        <h1 className="rf-title">My Recipes</h1>
      </header>

      <SearchFilterBar
        search={filters.search}
        onSearchChange={(val) =>
          setFilters((prev) => ({ ...prev, search: val }), { replace: true })
        }
        activeCount={activeCount}
        filtersOpen={drawerOpen}
        onToggleFilters={() => {
          setDrawerMode("filter");
          setDrawerOpen((o) => !o);
        }}
      />

      <QuickFilterBar
        filters={filters}
        pinned={pinned}
        unpinnedActive={unpinnedActive}
        activeCount={activeCount}
        onToggleFilter={handleToggleFilter}
        onPinFilter={togglePin}
        onClearAll={handleClearFilters}
      />

      <main>
        <RecipeFeed
          recipes={data.items}
          total={data.total}
          totalAccessible={data.totalAccessible}
          page={data.page}
          totalPages={data.totalPages}
          loading={loading}
          error={error}
          hasActiveFilters={activeCount > 0 || filters.search.trim().length > 0}
          onClearAll={handleClearAllIncludingSearch}
          onPageChange={setPage}
        />
      </main>

      <FilterDrawer
        open={drawerOpen}
        isMobile={isMobile}
        mode={drawerMode}
        onModeChange={setDrawerMode}
        onClose={() => setDrawerOpen(false)}
        filters={filters}
        availableOptions={data.availableOptions}
        accessibleTags={data.accessibleTags}
        totalMatches={data.total}
        pinned={pinned}
        onToggleFilter={handleToggleFilter}
        onClearAll={handleClearFilters}
        onTogglePin={togglePin}
        onMovePinned={movePinned}
        onResetDefaults={resetDefaults}
      />

      <AddRecipeMenu
        open={menuOpen}
        onToggle={() => setMenuOpen((prev) => !prev)}
        onClose={() => setMenuOpen(false)}
        onSelectImport={() => setImportOpen(true)}
        onSelectWrite={() => showToast("Opening recipe editor")}
      />

      <ImportRecipeSheet
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onSubmit={handleImportSubmit}
      />
    </div>
  );
}

export default App;
