# Can Alchemy.run and Effect carry the backend on Cloudflare?

Research for [#4](https://github.com/sami3ullah/recipe-dock/issues/4). Researched 2026-12-03 against primary sources: alchemy.run docs, the published npm tarballs (source read directly), effect.website, developers.cloudflare.com, better-auth.com. Versions checked on npm the same day.

## Short answer

Yes, with two caveats that the stack decision has to accept on purpose:

1. **Alchemy v2 is still beta.** The current line is `alchemy@2.0.0-beta.88` (npm `latest`, published 2026-12-03). It ships roughly weekly, and beta.88 alone listed 24 breaking changes. It is now itself built on Effect and pins `effect ~4.2.0` as a peer. The old v1 line stopped at `0.94.0` (2026-08-01). There is no stated date for 2.0 stable.
2. **Free plan CPU is the binding constraint, not Effect.** Workers Free allows 10 ms CPU per HTTP request. Effect's per-request overhead measured here is around 0.04 ms. The real risk is Better Auth's default scrypt password hashing, which is reported to exceed 10 ms on its own.

Every Cloudflare resource Recipe Dock needs is covered by Alchemy, and Alchemy + Effect has first-party glue for D1 (Effect SQL and Drizzle), Workers AI and Better Auth.

## Versions (as of 2026-12-03)

| Package | Version | Notes |
|---|---|---|
| `alchemy` | 2.0.0-beta.88 | core, Apache-2.0; peer `effect ~4.2.0`, `vite ^7 or ^8` |
| `@alchemy.run/cloudflare` | 2.0.0-beta.88 | Cloudflare provider |
| `@alchemy.run/better-auth` | 2.0.0-beta.88 | peer `better-auth ^1.7.5` |
| `@alchemy.run/drizzle` | 2.0.0-beta.88 | pins `drizzle-orm 1.0.0-rc.5` |
| `effect` | 4.2.0 (2026-12-02) | 4.0.0 shipped 2026-10-01 |
| `@effect/sql-d1` | 4.2.0 | marked `@stability unstable` |
| `drizzle-orm` | `latest` 0.45.4, `rc` 1.0.0-rc.6 | Effect integrations only in 1.0 rc |
| `better-auth` | 1.7.29 | |
| `react-router` | `latest` 8.5.3, `version-7` 7.18.7 | v7 is now the previous major |
| `@tanstack/react-start` | 1.170.0 | |
| `@opennextjs/cloudflare` | 1.20.19 | |

Sources: `npm view <pkg>`; [Alchemy blog](https://alchemy.run/blog); `alchemy` package.json `peerDependencies`.

## Alchemy

### Cloudflare resource coverage

All verified in the `@alchemy.run/cloudflare@2.0.0-beta.88` source tree and the [Cloudflare provider docs](https://alchemy.run/cloudflare).

| Need | Alchemy | Notes |
|---|---|---|
| Workers | `Cloudflare.Worker` ([docs](https://alchemy.run/cloudflare/compute/workers)) | Effect-native handler or plain `async fetch` with `env` bindings |
| D1 with migrations | `Cloudflare.D1.Database({ migrations: "./migrations" })` ([docs](https://alchemy.run/cloudflare/data/d1)) | Applies pending `.sql` files on each deploy, tracked in `__alchemy_migrations`; adopts databases already migrated by wrangler or drizzle-kit; also accepts a Drizzle schema. Supports `primaryLocationHint`, `jurisdiction`, `readReplication` |
| R2 | `Cloudflare.R2.Bucket` ([docs](https://alchemy.run/cloudflare/data/r2)) | Bindings for read / write / read-write, presigned GET/PUT URLs (useful for Original Photo and Cover Photo uploads) |
| Workers AI | `Cloudflare.Workers.AI()` binding ([docs](https://alchemy.run/cloudflare/ai/workers-ai)) | No resource (account-level). Effect form returns typed `WorkersAIError`; `ai.model({...})` gives an Effect AI `LanguageModel` layer for structured output |
| Custom domains | Worker `domain` prop, `Route` ([docs](https://alchemy.run/cloudflare/networking/custom-domains)) | DNS record and certificate managed |
| Secrets | Worker env secrets via `Config.Redacted`, plus Secrets Store ([docs](https://alchemy.run/cloudflare/security/secrets-env)) | |
| Queues | `Cloudflare.Queues.*` ([docs](https://alchemy.run/cloudflare/messaging/queues)) | Producer, consumer, dead letter |
| Cron Triggers | `CronEventSource` ([docs](https://alchemy.run/cloudflare/messaging/cron)) | |
| Images | `Cloudflare.Images` binding, variants, signing keys ([API ref](https://alchemy.run/providers/cloudflare/images)) | No guide page, API reference only |
| Also there | KV, Durable Objects, Workflows, Turnstile, Access, Rate Limit, Analytics Engine, AI Gateway, Vectorize | |

### State

- State is pluggable: local files, in-memory, HTTP store, bucket stores (`alchemy/src/State`).
- `Cloudflare.state()` deploys a **state store into your own account**: a Worker + Durable Object, with a bearer token and AES encryption key kept in the account's Secrets Store. Credentials are cached locally per profile. Secrets in state are encrypted ([beta.88 notes](https://alchemy.run/blog/2026-12-01-beta-88/); source `@alchemy.run/cloudflare/src/StateStore`).
- Consequence: no third-party state service and nothing to keep in git, but the store uses a Worker and a Secrets Store slot in the Free account. All deployers must upgrade Alchemy together because state formats change between betas.

### Environments: stages and previews

- A **stage** is a full, isolated copy of the stack (`${app}-${stage}-${id}` default naming, e.g. a separate D1 per stage). Use stages for `prod` and for anything needing its own data.
- A **Preview** (`preview: { of: parentWorker }`) is a named copy of one Worker with its own URL and bindings, defaulting to a name like `pr-123`; destroying it leaves the parent up. Crons, queue consumers and production routes stay on production. Preview URLs are public; Cloudflare Access is on for previews by default ([docs](https://alchemy.run/cloudflare/compute/previews)).
- `alchemy dev` runs Workers in workerd with local simulators for D1 (migrations applied), R2, KV, Queues, Durable Objects, Secrets Store and Images (sharp). Anything without a simulator, or opted in with `Alchemy.remote()`, deploys into a personal dev stage. The local dev page does not mention Workers AI; assume it calls the real service ([docs](https://alchemy.run/cloudflare/local-development)).

### Framework integration

All go through `Cloudflare.Website.*`, which injects Alchemy's own Vite plugin (remove `@cloudflare/vite-plugin`). `nodejs_compat` is on by default.

| Framework | Resource | Status |
|---|---|---|
| React Router | `Cloudflare.Website.Vite` ([docs](https://alchemy.run/cloudflare/frontend/react-router)) | The guide now targets **React Router v8 in RSC mode**. Plain v7 framework mode is a Vite app and should work through `Website.Vite`, but the guide does not show it, and v7 is now the previous major |
| TanStack Start | `Cloudflare.Website.Vite` ([docs](https://alchemy.run/cloudflare/frontend/tanstack-start)) | One `vite build`; bindings read through a deferred `env` proxy over `cloudflare:workers`; `alchemy dev` gives HMR with bindings. Example shows a service binding to a separate backend Worker |
| Next.js | `Cloudflare.Website.Nextjs` ([docs](https://alchemy.run/cloudflare/frontend/nextjs)) | Uses OpenNext. No `runtime = "edge"`, no PPR or `"use cache"`, `next/image` optimization needs Cloudflare Images on a zone |

In every case the framework's own server code is plain async; Effect is required only in `alchemy.run.ts` (the stack) and in Workers you choose to write Effect-native.

## Effect on Workers

### Status

Effect 4.0.0 shipped 2026-10-01; 4.2.0 is current. Many former satellite packages (`http`, `http-api`, `rpc`, `sql`, `ai`, `reactivity`) now live inside `effect`. `effect/Schema` is marked `@stability stable`; `effect/sql`, `http-api`, `rpc` and `@effect/sql-d1` are `@stability unstable`, which the project says may change in minor releases ([4.0 release post](https://effect.website/blog/releases/effect/40/)). Alchemy beta.88 notes treat every Effect minor as a deliberate upgrade for this reason.

### Bundle size and CPU

The Effect team quotes 7.1 kB gzip for a minimal program, down from 35.6 kB in 3.x ([4.0 post](https://effect.website/blog/releases/effect/40/)). A quick local measurement for Recipe Dock-shaped code (esbuild, minified, `effect@4.2.0`, Node 24 on Apple silicon; indicative only, not workerd):

| Worker | Bundle raw / gzip | Module init | Warm request |
|---|---|---|---|
| Plain D1 query | 0.2 kB / 0.2 kB | 0.2 ms | 0.004 ms |
| Effect + Schema decode | 76 kB / 26 kB | 2.5 ms | 0.004 ms |
| Effect + Schema + `@effect/sql-d1`, decode 20 Recipes, layer built per request | 143 kB / 49 kB | 5.6 ms | 0.042 ms |

- Importing from the `effect` barrel (`import { Effect } from "effect"`) instead of subpaths pulled 364 kB raw in esbuild. Alchemy bundles with rolldown and marks Effect as pure, which addresses this, but it is worth checking in the real build.
- Workers Free: 10 ms CPU per HTTP request and per Cron Trigger, 1 s startup, 64 MiB uncompressed size, 128 MB memory, 100,000 requests/day ([limits, updated 2026-11-25](https://developers.cloudflare.com/workers/platform/limits/)). Effect's overhead is two orders of magnitude below the CPU limit and its size is far below the size limit. No published Effect-on-Workers benchmark was found.

### D1 / SQL options

1. **`@effect/sql-d1`** (Alchemy wraps it as `SQL.D1(d1)` in `@alchemy.run/cloudflare/D1/SQL`): template-literal SQL, typed `SqlError`, implements Effect's `SqlClient`, so `SqlSchema` / `SqlResolver` and Schema-decoded rows work. Raw `D1Database` is available for D1 sessions (read-your-writes with read replicas).
2. **Drizzle via `drizzle-orm/effect-d1`**: first-party in Drizzle 1.0 rc (rc.6, 2026-11-20), built on `@effect/sql-d1`; queries are Effects. Alchemy wraps it as `Drizzle.D1(d1, { relations })` and pins `drizzle-orm 1.0.0-rc.5` exactly. D1 migrations still come from `drizzle-kit generate` and are applied by the D1 resource on deploy.
3. Plain `drizzle-orm/d1` (stable 0.45) wrapped in `Effect.tryPromise` by hand. Stable today, loses typed errors per query.

Option 2 gives a typed schema, generated migrations and Effect errors in one, but it stacks two pre-1.0 pieces (Drizzle rc and an unstable Effect module). Option 1 is the smaller dependency surface.

### Schema for Recipes and AI output

`effect/Schema` is stable in 4.x and exports `JsonSchema` and `StandardSchema`. One Schema can validate a Recipe at the API boundary, decode D1 rows, and describe the JSON shape asked of Workers AI for Photo Import, then decode the model's answer (`ai.model({...})` yields an Effect AI `LanguageModel` that supports structured output). A failed or partial decode could still become a Draft for the owner to fix, which fits the Draft rule.

### Better Auth

- `@alchemy.run/better-auth` provides `BetterAuth(options)` as an Effect service: every `auth.api.*` call is an Effect with a tagged `BetterAuthApiError`; the database comes from a Layer (`CloudflareD1(AuthDb)`), migrations run at deploy (and against the local simulator in dev), and the secret is auto-provisioned ([beta.71 notes](https://alchemy.run/blog/2026-08-12-beta-71/); package source).
- Better Auth itself only needs an HTTP-style driver on Workers (D1 qualifies) and recommends against KV as `secondaryStorage` (60 s minimum TTL) ([Better Auth Cloudflare guide](https://better-auth.com/docs/guides/cloudflare)).
- **Free plan risk:** Better Auth hashes passwords with scrypt by default ([security reference](https://better-auth.com/docs/reference/security)). Community reports show sign-up / sign-in exceeding the Worker CPU limit ([example](https://answeroverflow.com/m/1344293536778031144)); no official fix was found. On Workers Free this points to passwordless sign-in (magic link, OAuth, passkeys) rather than email + password, or a paid plan. The auth-method ticket should decide this.

### How deep Effect can go

| Depth | What it means | Trade-off |
|---|---|---|
| A. IaC only | Effect in `alchemy.run.ts`; app code plain async with `env` | Lowest learning cost; unavoidable minimum with Alchemy v2 |
| B. Server only (recommended) | Effect-native backend Worker(s) or server modules: Schema at boundaries, `SqlClient`/Drizzle-Effect, Workers AI, Better Auth service; framework routes call into it (or via a service binding with typed RPC, as in the TanStack Start example) | Typed errors and Schema where data enters the system; UI stays idiomatic React |
| C. Server and client | Also `HttpApi`/`rpc` clients and `@effect/atom-react` 4.2.0 for client state | Shared Schema end to end, but adds Effect to the client bundle and relies on modules marked unstable |

## Recommendation

- **Alchemy: adopt, pinned.** It covers every resource Recipe Dock needs, has real previews and stages, and offers an in-account state store. Pin exact versions of `alchemy`, `@alchemy.run/*` and `effect`, upgrade deliberately, and read each beta's breaking-change list. The fallback if betas churn too much is wrangler, since the D1 migration table and Worker shapes are adoptable.
- **Effect: server only (depth B).** Use Schema for Recipes and Photo Import output, `@effect/sql-d1` (or Drizzle effect-d1 if a schema-first ORM is wanted), and the Better Auth Effect service. Keep the client as plain React unless a later ticket finds a reason to go further.
- **Framework fit:** TanStack Start and React Router (now v8) both fit through `Website.Vite`; Next.js works through OpenNext with feature gaps. This does not decide the framework ticket by itself.
- **Watch the 10 ms CPU budget for auth**, not for Effect: plan for passwordless sign-in on Workers Free.

## Open points for other tickets

- Whether Queues, Images and Secrets Store fit inside the Free plan's quotas (pricing ticket).
- Auth methods given the scrypt CPU issue.
- Whether plain React Router v7 framework mode deploys cleanly via `Website.Vite` (a prototype would confirm in minutes).
