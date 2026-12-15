import type { RecipeTeaser } from "@recipe-dock/domain"
import { totalTimeLabel } from "@recipe-dock/domain"

const escapeHtml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")

const escapeXml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;")

/** Serializes JSON for `<script type="application/ld+json">`, escaping `<` so it cannot close the tag. */
const safeJsonLd = (data: unknown) => JSON.stringify(data).replaceAll("<", "\\u003c")

const regionNames = new Intl.DisplayNames(["en"], { type: "region" })

const countryLabel = (code: string | null): string | null => {
  if (code === null) return null
  try {
    return regionNames.of(code) ?? code
  } catch {
    return code
  }
}

const plural = (n: number, singular: string, pluralWord = `${singular}s`) =>
  `${n} ${n === 1 ? singular : pluralWord}`

/**
 * Shared Hearth palette styles for server-rendered teaser and gone pages.
 * Light and dark modes follow the device with zero client JS and < 1 ms CPU.
 */
const PAGE_STYLES = `
:root{color-scheme:light dark;--bg:#FBF7F1;--card:#FFFFFF;--sunken:#F3ECE2;--fg:#1E1713;--muted:#6B5D54;--brand:#C2491D;--brand-fg:#FFF8F3;--line:rgba(30,23,19,0.12);--line-strong:rgba(30,23,19,0.28)}
@media (prefers-color-scheme:dark){:root{--bg:#17120F;--card:#221B17;--sunken:#2B221D;--fg:#F5EDE6;--muted:#B2A398;--brand:#E8833A;--brand-fg:#17120F;--line:rgba(245,237,230,0.14);--line-strong:rgba(245,237,230,0.32)}}
*{box-sizing:border-box}
body{margin:0;min-height:100dvh;display:flex;flex-direction:column;background:var(--bg);color:var(--fg);font-family:Figtree,ui-sans-serif,system-ui,-apple-system,sans-serif;line-height:1.5;-webkit-font-smoothing:antialiased}
header.top{padding:20px 20px 0;max-width:720px;width:100%;margin:0 auto}
.wordmark{font-weight:700;font-size:20px;letter-spacing:-0.02em;color:var(--fg);text-decoration:none}
main{flex:1;width:100%;max-width:720px;margin:0 auto;padding:32px 20px 48px}
.card{background:var(--card);border:1px solid var(--line);border-radius:24px;padding:28px;display:flex;flex-direction:column;gap:18px}
.cover{width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:16px;background:var(--sunken)}
h1{margin:0;font-family:"DM Serif Display",Georgia,serif;font-size:clamp(2rem,5vw,2.75rem);font-weight:400;line-height:1.12;letter-spacing:-0.01em}
.desc{margin:0;font-size:1.125rem;color:var(--muted)}
.byline{margin:0;font-size:0.95rem;color:var(--muted)}
.meta{margin:0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:10px 18px;font-size:0.95rem;color:var(--fg)}
.tags{margin:0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:8px}
.tag{background:var(--sunken);color:var(--fg);padding:4px 12px;border-radius:999px;font-size:0.875rem}
.cta-box{background:var(--sunken);border-radius:18px;padding:20px;display:flex;flex-direction:column;gap:12px;align-items:flex-start}
.cta-box p{margin:0;color:var(--muted);font-size:0.95rem}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:0 22px;border-radius:999px;background:var(--brand);color:var(--brand-fg);font-weight:600;font-size:1rem;text-decoration:none}
.btn:hover{opacity:0.92}
footer{margin-top:auto;border-top:1px solid var(--line);padding:22px 20px 40px;font-size:13px;color:var(--muted);display:flex;flex-wrap:wrap;gap:6px 18px;max-width:720px;width:100%;margin-left:auto;margin-right:auto}
footer .claim{flex:1 1 auto}
footer a{color:inherit;text-underline-offset:3px;text-decoration-color:var(--line-strong)}
footer a:hover{color:var(--fg)}
`.trim()

/**
 * Whether to include the Legal Notice (Impressum) link in server-rendered
 * signed-out footers. Match `apps/web/src/lib/legal.ts` before deploy.
 */
export const SHOW_LEGAL_NOTICE = true

const footerHtml = (showLegalNotice = SHOW_LEGAL_NOTICE) =>
  `<footer>
    <span class="claim">No ads. No tracking cookies. · &copy; ${new Date().getFullYear()} <a href="https://samidev.me" target="_blank" rel="noopener noreferrer">Muhammad Samiullah</a></span>
    <a href="/privacy">Privacy</a>
    <a href="/terms">Terms</a>${showLegalNotice ? '\n    <a href="/legal-notice">Legal notice</a>' : ""}
  </footer>`

const buildSchemaOrg = (teaser: RecipeTeaser, canonicalUrl: string, origin: string) => ({
  "@context": "https://schema.org",
  "@type": "Recipe",
  name: teaser.title,
  ...(teaser.description !== "" ? { description: teaser.description } : {}),
  ...(teaser.coverPhotoUrl !== null ? { image: [new URL(teaser.coverPhotoUrl, origin).href] } : {}),
  author: {
    "@type": "Person",
    name: teaser.author.displayName,
  },
  ...(teaser.totalTime !== null ? { totalTime: `PT${teaser.totalTime}M` } : {}),
  ...(teaser.tags.length > 0 ? { keywords: teaser.tags.join(", ") } : {}),
  datePublished: new Date(teaser.firstPublicAt).toISOString(),
  dateModified: new Date(teaser.updatedAt).toISOString(),
  url: canonicalUrl,
  interactionStatistic: [
    {
      "@type": "InteractionCounter",
      interactionType: "https://schema.org/LikeAction",
      userInteractionCount: teaser.likeCount,
    },
    {
      "@type": "InteractionCounter",
      interactionType: "https://schema.org/CommentAction",
      userInteractionCount: teaser.commentCount,
    },
  ],
})

/**
 * Renders the server-rendered logged-out teaser page for a Public Recipe.
 * Limited strictly to teaser fields; never includes Ingredients, Steps, Tips,
 * Comments or Originals.
 */
export const renderTeaserHtml = (
  teaser: RecipeTeaser,
  origin: string,
  options?: { readonly showLegalNotice?: boolean },
): string => {
  const path = `/recipes/${encodeURIComponent(teaser.id)}`
  const canonicalUrl = `${origin}${path}`
  const signInUrl = `/sign-in?redirect=${encodeURIComponent(path)}`
  const title = escapeHtml(teaser.title)
  const description = escapeHtml(teaser.description)
  const authorName = escapeHtml(teaser.author.displayName)
  const country = countryLabel(teaser.author.country)
  const byline = country === null ? `by ${authorName}` : `by ${authorName} · ${escapeHtml(country)}`
  const metaItems: Array<string> = []
  if (teaser.totalTime !== null) metaItems.push(escapeHtml(totalTimeLabel(teaser.totalTime)))
  metaItems.push(plural(teaser.likeCount, "like"))
  metaItems.push(plural(teaser.commentCount, "comment"))
  const ldJson = safeJsonLd(buildSchemaOrg(teaser, canonicalUrl, origin))

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${title} - Recipe Dock</title>
  ${teaser.description !== "" ? `<meta name="description" content="${description}">` : ""}
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
  <link rel="icon" href="/icon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <script type="application/ld+json">${ldJson}</script>
  <style>${PAGE_STYLES}</style>
</head>
<body>
  <header class="top"><a class="wordmark" href="/">recipedock</a></header>
  <main>
    <article class="card">
      ${teaser.coverPhotoUrl !== null ? `<img class="cover" src="${escapeHtml(teaser.coverPhotoUrl)}" alt="${title}">` : ""}
      <h1>${title}</h1>
      ${teaser.description !== "" ? `<p class="desc">${description}</p>` : ""}
      <p class="byline">${byline}</p>
      <ul class="meta" aria-label="At a glance">
        ${metaItems.map((item) => `<li>${item}</li>`).join("")}
      </ul>
      ${
        teaser.tags.length > 0
          ? `<ul class="tags" aria-label="Tags">${teaser.tags.map((tag) => `<li class="tag">${escapeHtml(tag)}</li>`).join("")}</ul>`
          : ""
      }
      <div class="cta-box">
        <p>Ingredients, steps and tips are kept for members.</p>
        <a class="btn" href="${escapeHtml(signInUrl)}">Sign in to read the whole recipe</a>
      </div>
    </article>
  </main>
  ${footerHtml(options?.showLegalNotice)}
</body>
</html>`
}

/**
 * Renders the HTTP 410 Gone page for a Recipe that stopped being Public.
 * Search engines drop it at once; a signed-out Group member can still sign in.
 */
export const renderGoneHtml = (
  recipeId: string,
  options?: { readonly showLegalNotice?: boolean },
): string => {
  const path = `/recipes/${encodeURIComponent(recipeId)}`
  const signInUrl = `/sign-in?redirect=${encodeURIComponent(path)}`
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="robots" content="noindex">
  <title>This Recipe isn't available - Recipe Dock</title>
  <link rel="icon" href="/icon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <style>${PAGE_STYLES}</style>
</head>
<body>
  <header class="top"><a class="wordmark" href="/">recipedock</a></header>
  <main>
    <section class="card">
      <h1>This Recipe isn&#39;t available</h1>
      <p class="desc">It is no longer public. If it was shared with your group, sign in to open it.</p>
      <div><a class="btn" href="${escapeHtml(signInUrl)}">Sign in</a></div>
    </section>
  </main>
  ${footerHtml(options?.showLegalNotice)}
</body>
</html>`
}

/** Renders `/sitemap.xml` listing every Published Public Recipe. */
export const renderSitemapXml = (
  entries: ReadonlyArray<{ readonly id: string; readonly updatedAt: number }>,
  origin: string,
): string => {
  const urls = entries
    .map(
      ({ id, updatedAt }) =>
        `<url><loc>${escapeXml(`${origin}/recipes/${encodeURIComponent(id)}`)}</loc><lastmod>${new Date(updatedAt).toISOString()}</lastmod></url>`,
    )
    .join("")
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`
}
