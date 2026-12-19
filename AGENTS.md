# Recipe Dock — Agent Guide

## Map

- **Routes**: `apps/web/src/routes/` uses TanStack file routes. `_app/` holds shell pages, `_editor/` the recipe editor (`recipes_.new.tsx`, `recipes_.$recipeId_.edit.tsx`), and `_cook/` Cook Mode. Quote any path containing `$` in shell commands, otherwise zsh expands it to nothing.
- **Domain model**: recipe fields live in `packages/domain/src/recipe.ts`, and the vocabulary in `GLOSSARY.md`. Read both before designing UI so it only shows data that exists.
- **Server**: HTTP handlers are in `packages/server/src/handlers.ts` and `api.ts`, and D1 stores are in `packages/server/src/<area>/*-store-d1.ts`. Architecture decisions are in `docs/adr/`.
- **Query keys**: use `apps/web/src/lib/query-keys.ts` and never write inline `queryKey` arrays.
- Search with `rg`, which skips `dist/` sourcemaps.

## Workflow

- Work in the `recipe-dock` checkout or an Orca worktree of it. Before editing, confirm `git remote get-url origin` points at `sami3ullah/recipe-dock`. Branch from `origin/main`.
- `pnpm install` installs git hooks: pre-commit runs fmt and lint, and pre-push runs typecheck. Run `pnpm check` before pushing.
- **UI changes**: run `pnpm shots`, then look at `apps/web/test-results/shots/{desktop,mobile}/` before pushing. Run `pnpm e2e` (desktop and mobile) when changing `AppShell`, navigation, floating actions or sheets. Local dev data: `pnpm dev`, then `pnpm seed`.
- **PRs are done only when CI is green.** After every push, run `pnpm pr:watch` in the background and wait. It exits non-zero and prints the failing log lines. Fix the root cause, push, and watch again.
- Review findings go on the PR as a review comment (`gh pr review <n> --comment`), not in new issues.

## Standards

Lint enforces the mechanical rules: file and function size, UI-primitive roles, global key listeners, pure state updaters, `sr-only` file inputs, `Effect.all` concurrency, and unused exports via knip. Never add files to the legacy allowlists in `.oxlintrc.json`. The reviewer checks judgement calls in `CODING_STANDARDS.md`.
