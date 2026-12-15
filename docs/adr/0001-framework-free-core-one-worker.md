# Framework-free core behind ports, deployed as one Worker

Recipe Dock's business logic (Recipes, Drafts, Groups, Visibility, Photo Import, search, permissions) lives in `packages/domain` as plain TypeScript plus `effect/Schema`. It never imports a framework, UI library or Cloudflare API. It reaches storage, auth and AI only through interfaces ("ports") that `packages/server` implements with Effect (Drizzle on D1, R2, Workers AI, Better Auth). The browser talks to the server through a framework-free Effect HttpApi mounted under `/api/*`, and app code imports components only from our own `packages/ui`, never from UI SDK directly. We chose this so the framework (TanStack Start today), the component library (UI SDK today) and the database adapter can each be replaced within the React ecosystem by rewriting one thin outer layer. The cost is more indirection than calling TanStack server functions and libraries directly.

The code is a pnpm monorepo, but it deploys as **one Worker** that exports `fetch` (app and API) and `queue` (Photo Import). Swappability comes from package boundaries, not deployment boundaries. Package boundaries are enforced by pnpm's strict workspace dependencies and oxlint `no-restricted-imports`. Splitting into several Workers would add calls between Workers, versions to keep in step and more infrastructure, with no benefit at v1's size.

## Considered Options

- **TanStack server functions for the API**: the least code to write, but every call would be tied to TanStack Start. Rejected for swappability.
- **One package with lint rules only**: simpler, but boundaries enforced only by lint are easier to erode than package boundaries.
- **Several Workers (web, API, import consumer)**: more independent deploys, but more moving parts at no current gain. Revisit only if a concrete limit forces a split.

## Consequences

- `packages/domain` must stay free of framework, UI and Cloudflare imports. A change that needs one belongs in an adapter.
- Changing framework means rewriting `apps/web` (routes, pages and the `/api/*` mount). Changing component library means rewriting `packages/ui`.
- D1 is SQLite. FTS5 search and migrations are tied to the dialect, so moving to another database means rewriting those parts of the adapter.
