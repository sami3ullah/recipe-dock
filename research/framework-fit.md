# Which React framework and component library fit Cloudflare Workers?

Research for [#3](https://github.com/sami3ullah/recipe-dock/issues/3). Researched 2026-12-03 against primary sources (official docs, GitHub releases, npm registry). Versions and dates below are as of that day.

## Answer in short

- **Framework: TanStack Start (React), with React Router v8 (framework mode) as a close second. Not Next.js.** Both Vite frameworks fit Workers well. TanStack Start wins on the two stack givens that differ: Alchemy.run has a checked-in, live-tested TanStack Start example and a full-stack TanStack Start + Effect RPC guide, while Alchemy's tested React Router shape is the lower-level RSC mode only. Next.js on Workers means either vinext (beta) or OpenNext, plus React Server Components, which is the heaviest option for the 10 ms CPU limit.
- **Components: UI SDK, installed through the shadcn/ui CLI with the `ui-sdk` base** (added in shadcn 4.24.0, released 2026-12-03). The fallback is shadcn/ui on the Base UI base, which UI SDK's shadcn rules say it follows except for listed differences, so falling back is mostly mechanical.
- **The binding constraint is not the framework, it is the Workers Free plan's 10 ms CPU per request.** Cloudflare's own docs say SSR and authentication workloads typically use 10-20 ms. This hits every framework equally and needs its own decision (see "Cross-cutting risk").

## Workers Free plan limits (the yardstick)

From [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) (page modified 2026-11-25):

| Limit | Free | Notes |
| --- | --- | --- |
| CPU time per HTTP request | 10 ms | Waiting on fetch, D1, R2 does not count. "Heavier workloads that handle authentication, server-side rendering, or parse large payloads typically use 10-20 ms." Exceeding returns Error 1102. |
| Worker size | 64 MiB uncompressed, same as Paid | No compressed limit. Bundle size is no longer a differentiator. |
| Startup time | 1 s | Global scope must parse and execute within 1 s; larger bundles raise it. |
| Requests per day | 100,000 | Error 1027 beyond that. |
| Memory per isolate | 128 MB | |
| Subrequests | 50 (1,000 to internal services) | |

Note: OpenNext's own docs ([opennextjs/docs, cloudflare/index.mdx](https://github.com/opennextjs/docs/blob/main/pages/cloudflare/index.mdx)) still say 3 MiB Free / 10 MiB Paid compressed. That is stale against Cloudflare's limits page.

## Framework comparison

### Versions and maturity

| | React Router | TanStack Start | Next.js |
| --- | --- | --- | --- |
| Current | 8.5.3 (2026-11-24); v7 still patched (7.18.7) | @tanstack/react-start 1.170.0 (2026-11-28) | 16.5.0 (2026-12-02) |
| Stability | v8.0.0 on 2026-06-17; yearly majors under Open Governance ([changelog](https://github.com/remix-run/react-router/blob/main/CHANGELOG.md#v800)) | 1.0 declared stable 2026-10-13 ([blog](https://tanstack.com/blog/tanstack-start-1-0)), about 7 weeks ago | Stable, but the Workers path is not Next itself |
| Workers path | `@cloudflare/vite-plugin`; Cloudflare's default `create cloudflare --framework=react-router` template ([guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/react-router/), modified 2026-11-12) | `@cloudflare/vite-plugin` with `viteEnvironment: { name: "ssr" }`; `wrangler deploy` auto-detects ([guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/tanstack-start/), modified 2026-11-05) | Cloudflare now recommends **vinext** (Vite reimplementation of the Next API, "in beta", vinext 1.4.7) ([guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/), modified 2026-11-05). OpenNext (`@opennextjs/cloudflare` 1.20.19) is kept for apps that cannot migrate yet. |
| Baseline | React 19.2.7+, Vite 7+, Node 22.22+, ESM-only | React 18 or 19 | vinext needs React 19.3.1+, Vite 8 |
| Caveats on Workers | SPA mode unsupported with the Cloudflare Vite plugin; the old `@react-router/dev/vite/cloudflare` proxy was removed in v8 | Rsbuild unsupported; remove `nitro()`; prerender runs with local bindings at build time | vinext beta, check the compatibility dashboard; OpenNext does not support Node.js middleware |

### Fit with Recipe Dock's needs

**SSR and link-preview metadata for Public Recipe Share Links.** All three do SSR on Workers. React Router's `ssr: true` is the template default and routes export `meta` (v8 removed the deprecated `data` field; use `loaderData`). TanStack Start supports SSR and streaming; per-route `head` handles metadata. Next has `generateMetadata` via vinext. Both Vite frameworks also support build-time prerendering, which is unlikely to help Share Links because they are per-Recipe and dynamic. No differentiator here.

**PWA (installable, service worker, offline Recipe).** None of the three ships PWA support. The vite-pwa org published framework plugins on 2026-10-26 and 2026-11-01: [`@vite-pwa/react-router`](https://github.com/vite-pwa/react-router) (requires `@react-router/dev` ^8.1) and [`@vite-pwa/tanstack`](https://github.com/vite-pwa/tanstack) (nitro is an optional peer). Both are at 0.0.6 with 3 stars, so treat them as unproven; a hand-written Workbox or Serwist service worker (`@serwist/vite` 9.6.0, `vite-plugin-pwa` 2.0.0) works with either Vite framework. Inference, not from docs: for offline caching of a Recipe, the service worker can cache GET responses but not POST. React Router's client data loads are GET `.data` requests; TanStack Start server functions should be declared with `method: "GET"` for reads you want cached offline. Offline Cook Mode is still a separate decision on the map.

**Bindings (D1, R2, Workers AI) and Better Auth.**
- React Router: `context.cloudflare.env` in loaders and actions per Cloudflare's guide; `import { env } from "cloudflare:workers"` also works in any Worker code.
- TanStack Start: `import { env } from "cloudflare:workers"`. Alchemy's docs note that a top-level import breaks under the TanStack Start dev server and use a small Proxy wrapper to defer access ([Alchemy TanStack Start](https://alchemy.run/cloudflare/frontend/tanstack-start)).
- Next: `cloudflare:workers` under vinext; `getCloudflareContext()` under OpenNext.
- Better Auth (1.7.29 latest, 1.8 in beta) has integration pages for [React Router](https://better-auth.com/docs/integrations/react-router) (written for v7; the handler is plain `Request`/`Response`, so v8 should work unchanged, untested), [TanStack Start](https://better-auth.com/docs/integrations/tanstack) (with a `tanstackStartCookies` plugin for server-side cookie setting) and [Next.js](https://better-auth.com/docs/integrations/next). Its [Cloudflare guide](https://better-auth.com/docs/guides/cloudflare) requires `nodejs_compat`, `cf-connecting-ip` for rate limiting, no KV as secondary storage, and HTTP-style DB drivers. D1 works through Better Auth's built-in Kysely adapter or Drizzle; the CLI cannot reach D1 directly, so migrations run through an endpoint or Drizzle Kit.
- D1 from Effect: `@effect/sql-d1` 4.2.0 (peer `effect` ^4.2.0) is framework-independent.

**Effect in loaders, actions and server functions.** Effect is at 4.2.0. Any of the three can call `Effect.runPromise` on a per-request program from a loader, action or server function, so none blocks Effect. Differences (inference from the framework docs):
- React Router v8 makes middleware always-on and passes a typed `RouterContextProvider` to every loader and action ([v8 changelog](https://github.com/remix-run/react-router/blob/main/CHANGELOG.md#v800)), a natural place to provide a per-request Effect runtime or services.
- TanStack Start has typed full-stack middleware around server functions ([1.0 blog](https://tanstack.com/blog/tanstack-start-1-0)), and Alchemy documents a complete [TanStack Start + Effect RPC + Drizzle](https://alchemy.run/cloudflare/frontend/full-stack-tanstack-rpc-drizzle) app using Effect 4's `AtomRpc` and `@effect/atom-react`. This is the only first-party Effect-plus-framework walkthrough found.
- Next's Server Components and Server Actions model adds a client/server boundary Effect does not help with.

**Deployability with Alchemy.run.** Alchemy is now "Alchemy Effect" v2 (`alchemy` 2.0.0-beta.88 on npm `latest`, 2026-12-03; [alchemy-run/alchemy](https://github.com/alchemy-run/alchemy)), itself built on Effect. Its [frontend frameworks](https://alchemy.run/cloudflare/frontend/frontends) list covers all three:
- TanStack Start: `Cloudflare.Website.Vite`, no adapter or Wrangler config, "support is verified" by a checked-in example plus a live test with real R2 bindings. You must remove `@cloudflare/vite-plugin` because Alchemy injects its own and they are incompatible.
- React Router: `Cloudflare.Website.Vite`; the documented, live-tested shape is **RSC mode** wired directly on `@vitejs/plugin-rsc` with hand-written browser, SSR and Worker entries ([Alchemy React Router](https://alchemy.run/cloudflare/frontend/react-router)). The docs say a non-RSC single-environment SSR build "needs no `viteEnvironments`", but the checked-in `cloudflare-website-react-router` example is the RSC one. Standard framework mode (`reactRouter()` plugin, loaders, actions, typegen) under Alchemy is therefore plausible but not shown. This is the main gap against React Router.
- Next.js: `Cloudflare.Website.Nextjs` runs the OpenNext pipeline; vinext has its own resource and example.

### Scorecard

| Criterion | React Router v8 | TanStack Start | Next.js (vinext / OpenNext) |
| --- | --- | --- | --- |
| Workers deployment maturity | Strongest: Cloudflare default template, long Remix lineage | Good: Cloudflare-supported, but 1.0 only since 2026-10-13 | Weakest: vinext beta, OpenNext a compatibility layer |
| Free plan fit | Same 10 ms concern; no RSC needed | Same; RSC optional and off by default | RSC by design; heaviest |
| SSR + Share Link metadata | Yes | Yes | Yes |
| PWA | DIY or 0.0.x plugin | DIY or 0.0.x plugin | DIY |
| Better Auth | Docs (v7) | Docs + cookies plugin | Docs |
| Effect fit | Good (middleware context) | Good, with first-party Alchemy example | Awkward |
| Alchemy.run | Tested only in RSC mode | Tested, zero-config | Tested via OpenNext; vinext resource |

## Component library: UI SDK vs shadcn/ui

[UI SDK](https://ui-sdk.dev) ([vercel-labs/ui](https://github.com/vercel-labs/ui), Apache-2.0, repo created 2026-10-26, first npm beta 2026-11-12, now `@ui-sdk/react` 0.1.0-beta.24 on 2026-12-03):

- **React 19 requirement:** peer `react` and `react-dom` >=19, `@types/react` >=19.2.10. All three frameworks satisfy it (React Router v8 itself requires 19.2.7+).
- **SSR:** framework-agnostic. Parts render initial HTML on the server "including ARIA state and keyboard tab stops"; hydration attaches handlers. Needs `@ui-sdk/core/layer.css` imported first in the global stylesheet so closed content stays hidden before hydration. A strict CSP needs a style nonce meta tag plus `style-src-attr 'unsafe-inline'`. Docs only call out Next.js for `"use client"`; nothing framework-specific is needed for Vite frameworks.
- **Styling:** unstyled, "no styles, no dependencies, no providers, no portals". Style with Tailwind data-attribute variants (`data-pressed:` etc.), CSS Modules or plain CSS; optional `@ui-sdk/core/web.css` default look.
- **Mobile and touch:** strong fit for phone-first use. Menu, Select, Combobox, Autocomplete, Popover and Dialog take `presentation="auto"` to become a sheet on small touch screens. Sheets expose `--available-height` above the on-screen keyboard. A dialog opened by touch focuses its content, not the first input, "so no on-screen keyboard appears". A Drawer can be dragged and resized from an edge. Events report `source` (`touch`, `pen`, ...).
- **Accessibility:** follows WAI-ARIA Authoring Practices, RTL-aware, and ships `@ui-sdk/core/testing` to check a rendered widget against its pattern ([ACCESSIBILITY.md](https://github.com/vercel-labs/ui/blob/main/ACCESSIBILITY.md)).
- **API stability:** low. Beta under Vercel's beta terms ("framework, APIs, documentation, and behavior may change before general availability"); 24 beta releases in three weeks.
- **Component coverage:** 50+ components including Dialog, Drawer, Select, Combobox, Tabs, Toast, File Input, Image Cropper, Number Input, Textarea, Checkbox and Carousel. That covers the editor, Photo Import and Cook Mode needs.

**shadcn/ui** (`shadcn` 4.24.0, 2026-12-03) is a code-distribution CLI and registry with install guides for React Router and TanStack Start. As of 4.24.0 it offers **UI SDK as a base** next to Radix and Base UI ([release notes](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.24.0)). Its agent rules say a `ui-sdk` project "follows the Base UI rules ... except where this file says otherwise" and list the differences: no providers, popups render in place, ISO date strings for Calendar, and so on ([rules/ui-sdk.md](https://github.com/shadcn-ui/ui/blob/main/skills/shadcn/rules/ui-sdk.md)).

**Recommendation:** use shadcn/ui with `base: ui-sdk`. You get UI SDK's touch and sheet behaviours and shadcn's owned component source and theming. Fall back to shadcn/ui on **Base UI** (not Radix) if UI SDK churn bites: the component files and usage are closest, so the swap is a re-add rather than a rewrite. Reasons to prefer the fallback outright: UI SDK is three weeks old and beta-licensed, and the shadcn `ui-sdk` base is one day old.

## Cross-cutting risk: 10 ms CPU on the Free plan

This is the same for every framework and should be decided on the map, not here:

- Cloudflare itself puts SSR and auth at a typical 10-20 ms CPU, above the Free limit of 10 ms.
- Better Auth hashes passwords with `scrypt`, which is deliberately CPU-heavy ([email-password docs](https://better-auth.com/docs/authentication/email-password)). Email and password sign-in is likely to exceed 10 ms on its own. OAuth, magic links or passkeys avoid that cost.
- Ways to reduce risk: keep SSR thin (render the shell and above-the-fold Recipe, stream the rest), cache public Share Link HTML at the edge, avoid React Server Components, keep global-scope init small (1 s startup limit), and measure with Workers Logs CPU time early. The Paid plan raises CPU to 30 s by default.

## Open questions / not verified

- React Router v8 framework mode (non-RSC) under Alchemy v2 is not demonstrated by an Alchemy example; a 30-minute spike would settle it.
- Actual SSR CPU per request for each framework on Workers was not measured.
- The `@vite-pwa/*` framework plugins are too new to judge.
- Cloudflare's React Router guide still shows `context.cloudflare.env`; how that maps onto v8's mandatory `RouterContextProvider` was not checked in the template source.

## Sources

- Cloudflare: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [React Router guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/react-router/), [TanStack Start guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/tanstack-start/), [Next.js guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/)
- React Router: [CHANGELOG v8.0.0](https://github.com/remix-run/react-router/blob/main/CHANGELOG.md#v800), [releases](https://github.com/remix-run/react-router/releases)
- TanStack: [Start 1.0 is stable](https://tanstack.com/blog/tanstack-start-1-0), [releases](https://github.com/TanStack/router/releases)
- Next.js on Workers: [vinext](https://github.com/cloudflare/vinext), [OpenNext Cloudflare docs](https://github.com/opennextjs/docs/blob/main/pages/cloudflare/index.mdx)
- Alchemy: [llms.txt index](https://alchemy.run/llms.txt), [TanStack Start](https://alchemy.run/cloudflare/frontend/tanstack-start), [React Router](https://alchemy.run/cloudflare/frontend/react-router), [Next.js](https://alchemy.run/cloudflare/frontend/nextjs), [Full-stack TanStack + Effect RPC](https://alchemy.run/cloudflare/frontend/full-stack-tanstack-rpc-drizzle), [examples](https://github.com/alchemy-run/alchemy/tree/main/examples)
- Better Auth: [Cloudflare guide](https://better-auth.com/docs/guides/cloudflare), [React Router](https://better-auth.com/docs/integrations/react-router), [TanStack Start](https://better-auth.com/docs/integrations/tanstack), [Effect](https://better-auth.com/docs/integrations/effect)
- UI SDK: [ui-sdk.dev llms.txt](https://ui-sdk.dev/llms.txt), [React docs](https://ui-sdk.dev/docs/react/llms.txt), [repo](https://github.com/vercel-labs/ui)
- shadcn/ui: [llms.txt](https://ui.shadcn.com/llms.txt), [4.24.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.24.0), [ui-sdk rules](https://github.com/shadcn-ui/ui/blob/main/skills/shadcn/rules/ui-sdk.md)
- PWA: [vite-pwa/react-router](https://github.com/vite-pwa/react-router), [vite-pwa/tanstack](https://github.com/vite-pwa/tanstack), [vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa)
- npm registry dist-tags for all versions quoted (queried 2026-12-03)
