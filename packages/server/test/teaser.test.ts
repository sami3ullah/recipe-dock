import { describe, expect, it } from "vitest"

import { RecipeId } from "@recipe-dock/domain"

import { renderTeaserHtml } from "../src/teaser/render-teaser.ts"
import { teaserCacheKey } from "../src/teaser/teaser-cache.ts"
import { like, postComment } from "./engagement.ts"
import { createGroup } from "./groups.ts"
import { setup } from "./harness.ts"
import { uploadCoverPhoto } from "./photos.ts"
import {
  createDraft,
  createPublished,
  deleteRecipe,
  ingredient,
  json,
  publish,
  publishableRecipe,
  step,
  tip,
  unpublish,
} from "./recipes.ts"

const extractJsonLd = (html: string): unknown => {
  const match = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)
  if (match === null) throw new Error("missing JSON-LD script in teaser HTML")
  return JSON.parse(match[1] ?? "")
}

describe("Logged-out Public Recipe teaser", () => {
  it("renders teaser fields, schema.org Recipe JSON-LD, sign-in CTA and legal footer without leaking Ingredients, Steps or Comments", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal Khan" })
    await api.call("/api/me", {
      as: aisha,
      method: "PATCH",
      ...json({ displayName: "Aisha Khan", country: "PK" }),
    })

    await api.clock.setTime(Date.UTC(2027, 0, 10, 12, 0, 0))
    const photoId = await uploadCoverPhoto(api, aisha)
    const recipe = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({
        title: "Nani's Sunday Biryani",
        description: "Layered saffron rice cooked slowly for Eid.",
        totalTime: 120,
        tags: ["biryani", "festive"],
        coverPhotoId: photoId,
        tips: [tip("secret-recipe-tip-never-shown")],
        ingredients: [ingredient("secret-cardamom-pods"), ingredient("basmati-rice-secret")],
        steps: [
          step("secret-parboil-step-never-shown", { tips: [tip("secret-step-tip-never-shown")] }),
          step("secret-dum-step-never-shown"),
        ],
      }),
    )

    expect((await like(api, bilal, recipe.id)).status).toBe(200)
    expect(
      (await postComment(api, bilal, recipe.id, "secret-comment-body-never-shown")).status,
    ).toBe(200)

    const res = await api.call(`/recipes/${recipe.id}`)
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("text/html")
    expect(res.headers.get("cache-control")).toContain("s-maxage=")
    expect(res.headers.get("cdn-cache-control")).toBe("no-store")
    expect(res.headers.get("vary")).toBe("Cookie")
    expect(res.headers.get("x-robots-tag")).toBeNull()

    const coverPath = `/api/public/recipes/${recipe.id}/cover/${photoId}/large`
    const html = await res.text()
    expect(html).toContain("Nani&#39;s Sunday Biryani")
    expect(html).toContain("Layered saffron rice cooked slowly for Eid.")
    expect(html).toContain("Aisha Khan")
    expect(html).toContain("Pakistan")
    expect(html).toContain("1 to 2 hours")
    expect(html).toContain("biryani")
    expect(html).toContain("festive")
    expect(html).toContain(`src="${coverPath}"`)
    expect(html).toContain("1 like")
    expect(html).toContain("1 comment")
    expect(html).toContain("Sign in to read the whole recipe")
    expect(html).toContain(`/sign-in?redirect=${encodeURIComponent(`/recipes/${recipe.id}`)}`)
    expect(html).toContain('href="/privacy"')
    expect(html).toContain('href="/terms"')

    // Logged-out visitor can fetch the Public Recipe's Cover Photo
    const coverRes = await api.call(coverPath)
    expect(coverRes.status).toBe(200)
    expect(coverRes.headers.get("content-type")).toBe("image/jpeg")

    // Never leaks Ingredients, Steps, Tips, or Comment bodies
    expect(html).not.toContain("secret-cardamom-pods")
    expect(html).not.toContain("basmati-rice-secret")
    expect(html).not.toContain("secret-parboil-step-never-shown")
    expect(html).not.toContain("secret-dum-step-never-shown")
    expect(html).not.toContain("secret-recipe-tip-never-shown")
    expect(html).not.toContain("secret-step-tip-never-shown")
    expect(html).not.toContain("secret-comment-body-never-shown")

    // schema.org Recipe JSON-LD limited strictly to teaser fields
    const ld = extractJsonLd(html)
    expect(ld).toMatchObject({
      "@context": "https://schema.org",
      "@type": "Recipe",
      name: "Nani's Sunday Biryani",
      description: "Layered saffron rice cooked slowly for Eid.",
      image: [`http://localhost${coverPath}`],
      keywords: "biryani, festive",
      author: { "@type": "Person", name: "Aisha Khan" },
      totalTime: "PT120M",
      url: `http://localhost/recipes/${recipe.id}`,
    })
    expect(ld).not.toHaveProperty("recipeIngredient")
    expect(ld).not.toHaveProperty("recipeInstructions")
    expect(ld).not.toHaveProperty("comment")
  })

  it('returns 410 "gone" and purges the edge cache at once when a Public Recipe is narrowed, unpublished or deleted', async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const group = await createGroup(api, aisha, "Family")

    // 1. Narrowing Public -> Group
    const r1 = await createPublished(api, aisha, "public", publishableRecipe({ title: "Curry 1" }))
    expect((await api.call(`/recipes/${r1.id}`)).status).toBe(200)
    expect(await caches.default.match(teaserCacheKey(RecipeId.make(r1.id)))).toBeDefined()
    expect((await publish(api, aisha, r1, "group", [group.id])).status).toBe(200)
    expect(await caches.default.match(teaserCacheKey(RecipeId.make(r1.id)))).toBeUndefined()

    const gone1 = await api.call(`/recipes/${r1.id}`)
    expect(gone1.status).toBe(410)
    expect(gone1.headers.get("x-robots-tag")).toBe("noindex")
    expect(gone1.headers.get("cache-control")).toBe("private, no-store")

    // 2. Unpublishing a Public Recipe
    const r2 = await createPublished(api, aisha, "public", publishableRecipe({ title: "Curry 2" }))
    expect((await api.call(`/recipes/${r2.id}`)).status).toBe(200)
    expect((await unpublish(api, aisha, r2.id)).status).toBe(200)
    expect((await api.call(`/recipes/${r2.id}`)).status).toBe(410)

    // 3. Deleting a Public Recipe
    const r3 = await createPublished(api, aisha, "public", publishableRecipe({ title: "Curry 3" }))
    expect((await api.call(`/recipes/${r3.id}`)).status).toBe(200)
    expect((await deleteRecipe(api, aisha, r3.id)).status).toBe(200)
    expect((await api.call(`/recipes/${r3.id}`)).status).toBe(410)
  })

  it("redirects logged-out visitors of never-Public Recipes (Group, Private, Draft, missing) to sign in", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const group = await createGroup(api, aisha, "Family")

    const grp = await createPublished(api, aisha, "group", publishableRecipe(), [group.id])
    const priv = await createPublished(api, aisha, "private", publishableRecipe())
    const draft = await createDraft(api, aisha, publishableRecipe())

    const ids = [grp.id, priv.id, draft.id, "00000000-0000-0000-0000-000000000000"]
    const responses = await Promise.all(ids.map((id) => api.call(`/recipes/${id}`)))
    for (const [index, res] of responses.entries()) {
      const id = ids[index] ?? ""
      expect(res.status).toBe(302)
      expect(res.headers.get("location")).toBe(
        `/sign-in?redirect=${encodeURIComponent(`/recipes/${id}`)}`,
      )
      expect(res.headers.get("x-robots-tag")).toBe("noindex")
    }
  })

  it("serves a sitemap.xml listing only Published Public Recipes", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const group = await createGroup(api, aisha, "Family")

    const pub = await createPublished(api, aisha, "public", publishableRecipe({ title: "Public" }))
    const priv = await createPublished(api, aisha, "private", publishableRecipe({ title: "Priv" }))
    const grp = await createPublished(api, aisha, "group", publishableRecipe({ title: "Grp" }), [
      group.id,
    ])
    const draft = await createDraft(api, aisha, publishableRecipe({ title: "Draft" }))

    const res = await api.call("/sitemap.xml")
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("application/xml")

    const xml = await res.text()
    expect(xml).toContain(`http://localhost/recipes/${pub.id}`)
    expect(xml).not.toContain(priv.id)
    expect(xml).not.toContain(grp.id)
    expect(xml).not.toContain(draft.id)

    // Narrowing removes it from the sitemap too
    expect((await publish(api, aisha, pub, "private")).status).toBe(200)
    const xmlAfter = await (await api.call("/sitemap.xml")).text()
    expect(xmlAfter).not.toContain(pub.id)
  })

  it("renders the teaser well under 10 ms CPU", () => {
    const teaser = {
      id: RecipeId.make("00000000-0000-0000-0000-000000000001"),
      title: "Nani's Sunday Biryani",
      description: "Layered saffron rice cooked slowly for Eid.",
      totalTime: 120 as const,
      tags: ["biryani", "family", "festive"],
      coverPhotoUrl: "https://example.com/biryani.jpg",
      author: { displayName: "Aisha Khan", country: "PK" },
      likeCount: 42,
      commentCount: 7,
      firstPublicAt: Date.UTC(2027, 0, 10),
      updatedAt: Date.UTC(2027, 0, 10),
    }
    const start = performance.now()
    for (let i = 0; i < 100; i++) {
      renderTeaserHtml(teaser, "https://recipedock.com")
    }
    const avgMs = (performance.now() - start) / 100
    expect(avgMs).toBeLessThan(10)
  })
})
