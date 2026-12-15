# Recipe Dock — Coding Standards

Guidelines for humans and coding agents working in this repository.

## File Size & Modularity

- Keep source files **<= 250 non-blank, non-comment lines** and individual functions **<= 120 non-blank, non-comment lines** (enforced by `.oxlintrc.json`).
- Decompose components, hooks, and helpers by single responsibility (e.g., separate Web Share Target cache helpers, custom hooks for media/submission state, and focused tab panel components rather than monolithic forms).
- Never add new files to the temporary legacy `max-lines` / `max-lines-per-function` allowlists in `.oxlintrc.json`.

## UI Primitives & Accessibility

- Use `@recipe-dock/ui` primitives (`Popover`, `Sheet`, `Button`, etc.) for menus, popovers, dialogs, sheets, and interactive overlays instead of hand-rolling ARIA widgets, focusable backdrop `<button>` elements, or global `window.addEventListener("keydown")` listeners.
- Implement complete WAI-ARIA patterns when building custom controls (e.g., `role="tablist"`, `role="tab"`, `role="tabpanel"`, `aria-controls` / `aria-labelledby`, roving `tabIndex`, and arrow-key navigation).
- Add `tabIndex={-1}` and `aria-hidden="true"` to visually hidden `<input type="file" className="sr-only">` elements triggered by visible buttons so they do not create phantom keyboard tab stops.

## React & State Management

- Keep React state updaters (`setState((prev) => ...)`) **pure**: never call `setState`, `URL.createObjectURL`, `URL.revokeObjectURL`, or other side effects inside updater callbacks (React 19 StrictMode invokes updaters twice in dev).
- Prefer keyed remounts or derived state over calling `setState` synchronously inside `useEffect`.
- Guard write actions and forms with `useOnline()` / `isOnline()` and `OFFLINE_WRITE_MESSAGE`, and prevent sheets/dialogs from closing mid-upload while a submission is in flight.

## Verification & CI/CD

- Run `pnpm check` (`fmt:check`, `lint`, `typecheck`, `test`) before committing.
- Run Playwright E2E on **both `desktop` and `mobile` projects** (`pnpm e2e`) whenever changing `AppShell`, responsive navigation, floating actions, or sheets.
- **Never finish a PR task until CI/CD is 100% green**: after opening or pushing to a PR, always run `gh pr checks <number> --watch` (in the background) and wait for every check (`ci/*` and `deploy/*`) to pass. If any check fails, inspect the failed job logs/artifacts, fix the root cause, push, and re-verify until all checks pass.
