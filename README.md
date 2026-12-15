# Recipe Dock

A place to keep, polish, follow, and share recipes — including old family recipes rescued from paper — even offline.

Live at **[recipedock.samidev.me](https://recipedock.samidev.me)**.

## Features

- **Structured Recipe Authoring**: Ingredients with optional Ingredient Sections, quantity scaling by Yield, Linked Recipes (link an Ingredient to another Recipe for sauces, doughs, or spice mixes), ordered Steps, Tips, Warnings, and Cover Photos.
- **Photo & Text Import**: Turn photos of handwritten or printed recipes, or pasted text, into English Drafts via background queues and Workers AI, while preserving the Original photos or text as a private heritage record. Supports the PWA Web Share Target API on mobile.
- **Cook Mode & Offline PWA**: Step-at-a-time Cook Mode with inline Timers parsed from Steps, a Recipe Overview ingredient checklist, and offline-first caching powered by Workbox and persisted TanStack Query state.
- **Search, Facets & Quick Filters**: Full-text search (SQLite FTS5) paired with curated multi-value facets (Food Category, Cuisine, Meal Type), Time Filters, freeform Tags, and per-Member synced Quick Filters.
- **Groups, Visibility & Engagement**: Publish Recipes as Private, Group, or Public; share via Share Links (with public teaser pages for signed-out visitors); browse the Public Feed and Group Pages; engage with Likes, Favorites, threaded Comments, and in-app Notifications; report content for Moderator review.
- **Data Ownership**: Download a full Data Export (ZIP archive with Recipes and photos) and recover Deleted Recipes or an Account Deletion within 30 days.

## Architecture

Recipe Dock is a **pnpm monorepo** deployed as **one Cloudflare Worker** that serves both the web app/API (`fetch`) and background Import jobs (`queue`).

Business logic lives in `packages/domain` as framework-free TypeScript + `effect/Schema` behind port interfaces, while `packages/server` implements those ports for Cloudflare D1, R2, Queues, Workers AI, and Better Auth. See [ADR 0001: Framework-free core behind ports, deployed as one Worker](docs/adr/0001-framework-free-core-one-worker.md) and [ADR 0001: Curated facets and freeform tags](docs/adr/0001-curated-facets-and-freeform-tags.md) for details.

### Workspace Layout

| Path              | Package / Purpose                                                                                                                                         |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`        | `@recipe-dock/web` — TanStack Start / React 19 PWA, routes, Service Worker, and Playwright E2E suite                                                      |
| `packages/domain` | `@recipe-dock/domain` — Framework-free domain models, rules, Publish Checks, search/filter logic, and port interfaces                                     |
| `packages/server` | `@recipe-dock/server` — Effect HttpApi, Drizzle ORM (D1/SQLite) schema & migrations, Better Auth, R2 photos, Import queue consumer, and Worker entrypoint |
| `packages/ui`     | `@recipe-dock/ui` — Shared UI primitives, typography, illustrations, and Tailwind CSS v4 theme                                                            |
| `infra`           | `@recipe-dock/infra` — Alchemy infrastructure-as-code (`alchemy.run.ts`) for local dev, PR Previews, `dev`, and `prod`                                    |
| `docs/adr`        | Architecture Decision Records                                                                                                                             |
| `scripts`         | Helper scripts for deployment setup and CI migration checks                                                                                               |
| `GLOSSARY.md`     | Ubiquitous domain language used across the codebase                                                                                                       |
| `AGENTS.md`       | Coding standards and verification guidelines                                                                                                              |

### Tech Stack

- **Frontend**: React 19, TanStack Start, TanStack Router, TanStack Query, Tailwind CSS v4, `@ui-sdk/react`, Vite 8, `vite-plugin-pwa` (Workbox)
- **Backend & Core**: Effect (`effect/Schema`, HttpApi, `@effect/sql-d1`), Drizzle ORM, Better Auth (Google OAuth)
- **Infrastructure**: Cloudflare Workers, D1 (SQLite + FTS5), R2, Queues, Workers AI, managed with [Alchemy](https://alchemy.run)
- **Tooling & Quality**: TypeScript 7, pnpm 12, Oxlint, Oxfmt, Vitest (`@cloudflare/vitest-plugin`), Playwright

## Getting Started

### Prerequisites

- **Node.js 24+**
- **pnpm 12.26+** (matches `packageManager` in `package.json`; enable with `corepack enable`)

Local development runs entirely on local `workerd`, simulated D1, and local R2 — **no Cloudflare account or secrets are required**.

### Run Locally

```bash
git clone https://github.com/sami3ullah/recipe-dock.git
cd recipe-dock
pnpm install
pnpm --filter @recipe-dock/infra dev
```

This starts Alchemy in the `local` stage, applies D1 migrations automatically, and serves the app at **http://localhost:5173**.

#### Running Parallel Checkouts

Set `RECIPE_DOCK_PORT` to run multiple worktrees or checkouts side by side without port conflicts:

```bash
RECIPE_DOCK_PORT=5174 pnpm --filter @recipe-dock/infra dev
```

#### Local Authentication

- **Google OAuth**: Optional locally. If you want real Google sign-in during local development, set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `infra/.env` and register `http://localhost:5173/api/auth/callback/google` as an authorized redirect URI.
- **Test Sign-In**: Non-production stages (`local`, `dev`, `pr-*`) enable a test-only sign-in endpoint guarded by `TEST_SIGNIN_SECRET` (defaults to `local-test-signin-secret` locally).
- **Local Moderator**: `moderator@example.com` is granted the Moderator role automatically in `local` and PR Preview stages.

## Common Commands

Run from the repository root:

| Command                                         | Description                                                      |
| ----------------------------------------------- | ---------------------------------------------------------------- |
| `pnpm --filter @recipe-dock/infra dev`          | Start the full local stack (Vite + Worker + local D1/R2)         |
| `pnpm check`                                    | Run `fmt:check`, `lint`, `typecheck`, and `test`                 |
| `pnpm fmt`                                      | Format files with Oxfmt                                          |
| `pnpm fmt:check`                                | Check formatting without modifying files                         |
| `pnpm lint`                                     | Run type-aware Oxlint (`--deny-warnings`)                        |
| `pnpm typecheck`                                | Typecheck all workspace packages in parallel                     |
| `pnpm test`                                     | Run unit and API tests (Vitest + local D1)                       |
| `pnpm e2e`                                      | Run Playwright E2E tests on both `desktop` and `mobile` projects |
| `pnpm --filter @recipe-dock/server db:generate` | Generate a new Drizzle SQL migration from schema changes         |
| `pnpm --filter @recipe-dock/server auth:schema` | Regenerate the Better Auth Drizzle schema                        |

## Testing

### Unit & API Tests

```bash
pnpm test
```

Runs domain unit tests (`packages/domain`) and Worker/API integration tests (`packages/server`) against simulated D1 via `@cloudflare/vitest-plugin`.

### End-to-End Tests (Playwright)

Install Playwright browsers once if you haven't already:

```bash
pnpm --filter @recipe-dock/web exec playwright install chromium
```

Then run the E2E suite:

```bash
pnpm e2e
```

Playwright runs against both `desktop` (Desktop Chrome) and `mobile` (Pixel 7) projects and automatically starts the local Alchemy stack if it isn't already running. To run against a deployed Preview or `dev` environment instead, set `E2E_BASE_URL`, `TEST_SIGNIN_SECRET`, `CF_ACCESS_CLIENT_ID`, and `CF_ACCESS_CLIENT_SECRET`.

## Deployment & CI/CD

Infrastructure is defined in `infra/alchemy.run.ts` with four stages:

| Stage    | Trigger                                         | Notes                                                                                                                                   |
| -------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `local`  | Manual (`pnpm --filter @recipe-dock/infra dev`) | Local `workerd` & state in `infra/.alchemy/`. Never touches Cloudflare.                                                                 |
| `pr-<n>` | Pull request open / push                        | Cloudflare Worker Preview of `dev` with its own D1 and R2 bucket, behind Cloudflare Access. Destroyed automatically when the PR closes. |
| `dev`    | Push to `main`                                  | Shared deployed staging environment (`recipe-dock-dev.<subdomain>.workers.dev`).                                                        |
| `prod`   | Push to `main` (after `dev`)                    | Production at `https://recipedock.samidev.me` with daily cleanup cron (`0 3 * * *`) and test sign-in disabled.                          |

### CI Workflows

- **`.github/workflows/ci.yml`**: Runs formatting, linting, typechecking, linear D1 migration verification (`scripts/check-migration-order.sh`), Vitest unit/API tests, and sharded local Playwright E2E tests.
- **`.github/workflows/deploy.yml`**: Deploys PR Previews and runs sharded Playwright E2E against them; deploys `dev` and `prod` on pushes to `main` and verifies `/api/health`.

### Provisioning Secrets

To bootstrap Cloudflare, Google OAuth, Cloudflare Access, and GitHub Actions secrets for a new deployment, run the interactive setup wizard:

```bash
./scripts/setup-deploy.sh
```

Required secrets for deployed stages:

- `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`
- `BETTER_AUTH_SECRET`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- `TEST_SIGNIN_SECRET` (non-prod stages only)
- `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET` (for CI E2E against PR Previews)

## Contributing

- Read [`AGENTS.md`](AGENTS.md) for coding standards (file/function size limits, `@recipe-dock/ui` primitives, accessibility, React purity, and verification requirements).
- Read [`GLOSSARY.md`](GLOSSARY.md) to keep naming aligned with the domain model.
- Always run `pnpm check` before committing. If you change `AppShell`, responsive navigation, floating actions, or sheets, run `pnpm e2e` as well.
- Never edit or reorder already-committed Drizzle migrations in `packages/server/drizzle/`; generate new ones with `pnpm --filter @recipe-dock/server db:generate`.
