# Where will v1 hit Cloudflare free plan limits first?

Research for ticket #7. Researched 2026-12-03 against Cloudflare docs (each page's `dateModified` noted), Resend's pricing page and the Better Auth source.

## Answer in short

1. **Day one, with zero Members: password hashing.** Better Auth's default scrypt (N=16384, r=16) costs about 36 ms of CPU per sign-up or sign-in even on an Apple M4 Max. The Workers Free limit is 10 ms CPU per request. Email/password sign-in will hit Error 1102 at launch, regardless of traffic.
2. **Also day one: verification and password reset email.** On Workers Free, Cloudflare Email Service sends only to verified destination addresses in your own account, so it cannot email Members. A free third party like Resend allows 100 emails/day and 3,000/month. That caps sign-ups plus password resets at about 100 a day.
3. **Next, at a few thousand Photo Imports or Cover Photos:** R2 storage (10 GB-month) if Original Photos are kept at full phone resolution, and Images transformations (5,000 unique per calendar month) if Cover Photos are resized on the fly.
4. **Daily caps, hit at roughly 50-100 Photo Imports/day:** Workers AI's 10,000 Neurons/day (estimate; depends on the model from ticket #5).
5. **Scale walls, hit at about 1,500-3,000 daily active Members:** 100,000 Worker requests/day. D1 rows written (100,000/day) can be hit much sooner if Draft autosave rewrites many rows.

**Recommendation:** plan on Workers Paid ($5/month minimum per account) from launch. It removes walls 1 and 2 (30 s default CPU; Email Service to any recipient with 3,000 emails/month included) and lifts the request, D1 and Queues caps. The R2, Images and Workers AI free allowances are the same on Paid, with cheap usage pricing above them. Staying on Free would mean weakening the password hash below current guidance, or dropping email/password sign-in. That conflicts with the project's quality-first preference.

## Limits by product

### Workers ([limits](https://developers.cloudflare.com/workers/platform/limits/), modified 2026-11-25; [pricing](https://developers.cloudflare.com/workers/platform/pricing/), modified 2026-12-03)

| Limit | Workers Free | Workers Paid |
|---|---|---|
| Requests | 100,000/day, resets 00:00 UTC | 10M/month included, then $0.30/M |
| CPU time per HTTP request | 10 ms | 30 s default, up to 5 min; 30M CPU-ms/month included |
| CPU time for Cron Triggers | 10 ms | 30 s default, up to 15 min |
| Memory | 128 MB | 128 MB |
| Worker size | 64 MiB uncompressed (no compressed limit) | same |
| Subrequests per request | 50 | 10,000 |
| Cron Triggers per account | 5 | 1,000 |
| Static asset requests | free and unlimited | free and unlimited |
| Base price | $0 | $5/month minimum per account |

- Exceeding the daily request limit returns Error 1027 (or bypasses the Worker if the route "fails open").
- CPU time excludes time spent waiting on `fetch()`, KV or database queries. Exceeding it returns Error 1102. The docs mention "some built-in flexibility" for Workers that *infrequently* go over. A Worker that goes over consistently is terminated. You should not plan around that flexibility.
- Bundle size (64 MiB) is not a concern for any realistic framework choice.

### Password hashing under the 10 ms CPU limit

- Better Auth hashes passwords with scrypt by default ([security docs](https://better-auth.com/docs/reference/security)). Its implementation is `@better-auth/utils/password` (v0.5.1, inspected from the npm package): `N: 16384, r: 16, p: 1, dkLen: 64`. On `workerd` the package export resolves to `node:crypto` `scrypt`, which Workers supports natively ([node:crypto docs](https://developers.cloudflare.com/workers/runtime-apis/nodejs/crypto/)). Native code still counts as CPU time.
- Local benchmark (Node 24.21, Apple M4 Max, `node:crypto`, averaged over 10 runs). Cloudflare server cores are unlikely to be faster than this:

  | Hash | CPU per hash |
  |---|---|
  | scrypt N=16384 r=16 (Better Auth default) | 35.8 ms |
  | scrypt N=16384 r=8 | 17.9 ms |
  | PBKDF2-SHA256 600,000 iterations (OWASP baseline) | 44.8 ms |
  | PBKDF2-SHA256 100,000 iterations | 7.5 ms |

- Every sign-up, sign-in and password change pays this cost. Even the weaker variants exceed 10 ms. Only a hash far below current guidance fits, and it fits with no headroom for the rest of the request. Community reports agree: Better Auth on Workers Free hits "exceeded CPU" on auth routes ([Answer Overflow thread](https://answeroverflow.com/m/1344293536778031144)). This is secondary evidence; the benchmark above is the primary evidence.
- Better Auth's [Cloudflare guide](https://better-auth.com/docs/guides/cloudflare) does not mention CPU limits.
- Ways out: Workers Paid (30 s CPU), or a sign-in method with no password hash (passkeys or OAuth only). Weakening the hash is not recommended.

### D1 ([limits](https://developers.cloudflare.com/d1/platform/limits/), modified 2026-11-30; [pricing](https://developers.cloudflare.com/d1/platform/pricing/), modified 2026-10-30)

| Limit | Free | Workers Paid |
|---|---|---|
| Rows read | 5M/day | 25B/month included, then $0.001/M |
| Rows written | 100,000/day | 50M/month included, then $1.00/M |
| Storage | 5 GB total | 5 GB included, then $0.75/GB-month |
| Max database size | 500 MB | 10 GB (cannot be raised) |
| Databases per account | 10 | 1,000,000 |
| Queries per Worker invocation | 50 (a `db.batch()` counts as one) | 1,000 |
| Time Travel | 7 days | 30 days |

- Daily limits reset at 00:00 UTC. Once a limit is hit on Free, every query fails until the reset. At the storage cap, inserts and schema changes fail.
- Rows read counts every row *scanned*, not every row returned. A full scan of a 5,000-row table costs 5,000 reads. Indexes cut reads. Each write to an indexed column costs one extra row written per index.
- Hazards for Recipe Dock:
  - **Draft autosave.** Suppose a save rewrites a Recipe's Ingredients and Steps (say 30 rows, each with 1-2 indexes, about 60-90 rows written) every few seconds. Then one 10-minute editing session costs about 7,000+ rows written, and **about 15 editing sessions a day exhaust the 100,000 rows/day**. Debounce saves and write only what changed, or keep the Draft body in one row.
  - **Search and counts.** A `LIKE '%term%'` search or an unindexed filter scans the whole Recipes table on every call. So does `COUNT(*)` of Likes on every view. With 10,000 Recipes, 500 searches a day use the full 5M reads. Use FTS5 or indexed columns, and store Like counts on the Recipe row.
  - **Size.** A text Recipe with its Ingredients, Steps and indexes is roughly 5-20 KB (estimate). 500 MB holds about 25,000-100,000 Recipes plus Comments, so database size is not an early wall. Photos live in R2, not D1.

### R2 ([pricing](https://developers.cloudflare.com/r2/pricing/), modified 2026-10-30)

| | Free each month | Price above that |
|---|---|---|
| Storage (Standard class only) | 10 GB-month | $0.015/GB-month |
| Class A (PutObject, ListObjects, multipart...) | 1M | $4.50/M |
| Class B (GetObject, HeadObject) | 10M | $0.36/M |
| Egress | free | free |
| DeleteObject | free | free |

- The free tier is the same on both Workers plans. Using R2 at all requires buying an R2 subscription in the dashboard, with billing details, before the first bucket ([get started](https://developers.cloudflare.com/r2/get-started/)).
- **Original Photos are the storage driver.** A phone photo is about 2-5 MB. At about 3 MB each, 10 GB holds about **3,300 Original Photos**. Downscaling on the client to about 2048 px (about 0.5-1 MB) raises that to about 10,000-20,000, but reduces the heritage record's resolution. Even above the cap, storage is cheap: 100 GB costs about $1.35/month.
- Operations are not a near-term concern. Uploads use about 1-3 Class A ops per photo. Reads served through a cache use few Class B ops. Original Photos are visible only to the owner, so they must be served through the Worker. Each view then costs one Worker request plus one Class B op.

### Image resizing ([Images pricing](https://developers.cloudflare.com/images/pricing/), modified 2026-10-19)

- On the Free plan you can transform images stored outside Images, including in R2: **5,000 unique transformations per calendar month**. Above that, new transformations return error `9422`. Cached ones keep working. Free plans are never charged for going over. Paid plans pay $0.50 per 1,000 above 5,000.
- "Each combination of a source image and optimization parameters counts as a unique transformation." `format` and `quality` are excluded, so `format=auto` counts once. Three widths per Cover Photo cost 3. That means about **1,600 new Cover Photos per month** on Free, fewer if Original Photo thumbnails are transformed too.
- Images *storage* (hosted images) is Paid only.
- Avoiding this wall: resize on the client at upload and store 2-3 fixed sizes in R2. This needs no transformations, is cheaper, and is simpler to reason about.

### Workers AI ([pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), modified 2026-11-18)

- **10,000 Neurons/day free on both Free and Paid**, resetting 00:00 UTC. On Free, calls fail once it runs out. On Paid, extra use costs $0.011 per 1,000 Neurons.
- Vision model rates (Neurons per M tokens, input / output): llama-3.2-11b-vision-instruct 4,410 / 61,493; llama-4-scout-17b-16e-instruct 24,545 / 77,273; gemma-3-12b-it 31,371 / 50,560; mistral-small-3.1-24b-instruct 31,876 / 50,488.
- **Estimate only (ticket #5 owns the real numbers):** one Photo Import of about 3,000 input tokens (image plus prompt) and about 1,000 output tokens (Draft JSON in English) costs about 70-150 Neurons. That is **roughly 65-140 Photo Imports/day** on the free allocation, fewer if it needs retries or a second translation pass. On Paid, 100 extra imports a day cost about $0.05.

### Queues and Cron ([Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/); [Queues limits](https://developers.cloudflare.com/queues/platform/limits/), modified 2026-10-30)

- **Queues are available on Workers Free:** 10,000 operations/day, 24-hour message retention (fixed). Consumer limits are documented as applying to both plans: 30 s default CPU per consumer invocation, 15 min wall time, 100 messages per batch. Paid: 1M operations/month included, retention up to 14 days.
- **Cron Triggers on Free:** 5 per account, at 10 ms CPU each. That is enough for light jobs, such as purging long-Deleted Recipes in small batches.
- A Photo Import can run through a Queue (upload, then consumer calls Workers AI, then writes the Draft). At about 3-4 operations per message, 10,000 ops/day is far above the Workers AI daily cap.

### Transactional email (verification and password reset)

- **Cloudflare Email Service** ([pricing](https://developers.cloudflare.com/email-service/platform/pricing/), modified 2026-11-24; [limits](https://developers.cloudflare.com/email-service/platform/limits/), modified 2026-11-30):
  - On Workers Free, it sends only to verified destination addresses in your account, so it is **unusable for Members**.
  - On Workers Paid, it sends to any recipient: 3,000 emails/month included, then $0.35 per 1,000.
  - New accounts start with an unspecified "conservative daily quota" that rises with good sending behavior.
- **Resend Free** ([pricing](https://resend.com/pricing), checked 2026-12-03): 3,000 emails/month, **100 emails/day**, 3 domains, 30-day log retention. The next tier is Pro at $20/month for 50,000/month.
- So on Free, sign-ups plus password resets are capped at about 100/day. A launch spike, or a Share Link going viral, would block new Members from verifying.

## What triggers the first paid upgrade

| Wall | Triggered by | Rough level |
|---|---|---|
| Worker CPU (password hash) | any email/password sign-up or sign-in | **0 Members, day one** |
| Member email | Members must get verification/reset email; Cloudflare Email Service on Free cannot send to them | **day one** (or Resend Free: about 100/day) |
| D1 rows written | Draft autosave that writes too many rows | about 15 editing sessions/day if naive; not a concern with diff or single-row saves |
| R2 storage | full-resolution Original Photos | about 3,300 Photo Imports in total |
| Images transformations | on-the-fly Cover Photo sizes | about 1,600 new Cover Photos/month |
| Workers AI Neurons | Photo Imports | about 65-140/day (estimate) |
| D1 rows read | unindexed search and counts | about 500 searches/day at 10,000 Recipes if naive; very high with FTS and indexes |
| Worker requests | general use (static assets are free) | about 1,500-3,000 daily active Members at 30-60 Worker requests each |

The first two walls apply before any real usage, so the practical question is not *when* to pay but whether to start on Workers Paid. At $5/month it fixes both and leaves only the usage-priced walls (R2, Images, Workers AI). Those are cheap and degrade gracefully. With client-side resizing, they stay inside the free allowances for a family-and-friends scale app.

## Open points and caveats

- The benchmark ran on a fast desktop CPU. Measuring on Workers itself (`wrangler dev --remote` or a deployed Worker's CPU time metric) would confirm the margin, but the conclusion does not depend on it: the gap is 3.6x or more.
- Whether Queue consumer invocations count toward the 100,000/day Worker requests is not documented.
- The Workers AI cost per Photo Import is an estimate pending ticket #5.
- Workers Logs pricing changes on 2026-12-01. The Workers pricing page gives no numbers for it yet.
