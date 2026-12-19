# Coding Standards

The reviewer reads this file. It holds **judgement calls** only: anything mechanical belongs in lint (`.oxlintrc.json`, the repo lint plugin, knip), not here.

## Structure

- Split components, hooks and helpers by single responsibility. Examples: Web Share Target cache helpers, hooks for media and submission state, and one component per tab panel.
- Branch on discriminated unions (`scope.kind`, `status`, …) with `switch`, so `typescript/switch-exhaustiveness-check` catches new variants. An `if` chain over the same union in several files is a smell.
- Keep one source of truth for config that appears in two places, such as the share target in the manifest and Vite config. Otherwise add a test that keeps the copies equal.

## UI and accessibility

- Build menus, popovers, dialogs, sheets and tabs from `@recipe-dock/ui` primitives. If a primitive is missing, add it to `packages/ui` instead of building it inline.
- Custom controls implement the complete WAI-ARIA pattern: roles, `aria-controls` / `aria-labelledby`, roving `tabIndex`, and arrow-key navigation.
- Interactive elements contain phrasing content only. Never put `<div>`, `<p>` or `<ul>` inside a `<button>`.
- Animate only `transform` and `opacity`, and give press-scale or transform transitions a `motion-reduce:` fallback.

## State and data

- Prefer keyed remounts or derived state over calling `setState` synchronously inside `useEffect`.
- Guard write actions with `useOnline()` / `isOnline()` and `OFFLINE_WRITE_MESSAGE`. Sheets and dialogs must not close while a submission is in flight.
- Server scope and permission checks run through domain rules such as `viewMemberProfile`. A missing scope parameter is rejected, never widened. Every new scope gets contract tests in `packages/server/test/`.
- A feature that adds a data field covers the whole path: editor, detail view, filters, and an E2E test that runs through them.

## Pull requests

- One concern per PR. Dev-only helpers (dev sign-in, seed scripts) and unrelated test-timeout tweaks go in separate commits or PRs.
