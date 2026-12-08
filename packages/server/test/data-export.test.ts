import { env } from "cloudflare:workers"
import { describe, expect, it } from "vitest"

import {
  dataExportKey,
  DataExportId,
  MemberId,
  purgeAtOf,
  readZipEntries,
} from "@recipe-dock/domain"

import { commentOn, favorite, like } from "./engagement.ts"
import { createGroup, joined } from "./groups.ts"
import { setup } from "./harness.ts"
import { jpeg, type UploadTargetJson, uploadAsBrowser, uploadCoverPhoto } from "./photos.ts"
import { createDraft, createPublished, json, publishableRecipe } from "./recipes.ts"

const DAY_MS = 24 * 60 * 60 * 1000

const makeModeratorInDb = async (memberId: string) => {
  await env.DB.prepare(
    "insert into member_profile (member_id, is_moderator) values (?, 1) on conflict(member_id) do update set is_moderator = 1",
  )
    .bind(memberId)
    .run()
}

const uploadOriginalPhoto = async (
  api: ReturnType<typeof setup>,
  as: string,
  size = 4_096,
): Promise<{ readonly photoId: string; readonly bytes: Uint8Array }> => {
  const bytes = jpeg(size)
  const req = await api.call("/api/photos/originals", {
    as,
    method: "POST",
    ...json({ contentType: "image/jpeg", size: bytes.byteLength }),
  })
  expect(req.status).toBe(200)
  const { photoId, upload } = await req.json<{ photoId: string; upload: UploadTargetJson }>()
  expect(await uploadAsBrowser(upload, bytes)).toBe(200)
  const confirm = await api.call(`/api/photos/originals/${photoId}/confirm`, {
    as,
    method: "POST",
  })
  expect(confirm.status).toBe(200)
  return { photoId, bytes }
}

interface ExportViewJson {
  readonly id: string
  readonly status: string
  readonly sizeBytes: number | null
  readonly requestedAt: number
  readonly completedAt: number | null
  readonly expiresAt: number | null
  readonly downloadUrl: string | null
}

describe("Data Export", () => {
  it("builds a ZIP with profile, Recipes (Published, Draft, Recently deleted with purge date), Comments, Likes, Favorites, Groups, Originals and Cover Photos, and sends a 7-day Notification", async () => {
    const api = setup()
    const t0 = 1_750_000_000_000
    await api.clock.setTime(t0)

    const aisha = await api.signUpWithGoogle({ name: "Aisha" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })

    // Update profile
    await api.call("/api/me", {
      as: aisha,
      method: "PATCH",
      ...json({ displayName: "Aisha Kitchen", country: "PK" }),
    })

    // Published Recipe with Cover Photo
    const coverPhotoId = await uploadCoverPhoto(api, aisha)
    const published = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Nani's Biryani", coverPhotoId }),
    )

    // Draft Recipe
    const draft = await createDraft(api, aisha, publishableRecipe({ title: "Work in Progress" }))

    // Recently Deleted Recipe
    const toDelete = await createDraft(api, aisha, publishableRecipe({ title: "Old Dal" }))
    const deleteTime = t0 + 5_000
    await api.clock.setTime(deleteTime)
    expect(
      (await api.call(`/api/recipes/${toDelete.id}`, { as: aisha, method: "DELETE" })).status,
    ).toBe(200)

    // Engagement on Bilal's Public Recipe
    const bilalRecipe = await createPublished(api, bilal, "public")
    await like(api, aisha, bilalRecipe.id)
    await favorite(api, aisha, bilalRecipe.id)
    await commentOn(api, aisha, bilalRecipe.id, "Delicious!")

    // Group membership
    const group = await createGroup(api, bilal, "Family")
    await joined(api, aisha, group.inviteToken)

    // Originals (text + photo)
    const textImportRes = await api.call("/api/imports", {
      as: aisha,
      method: "POST",
      ...json({ kind: "text", text: "1 cup flour, mix and bake." }),
    })
    expect(textImportRes.status).toBe(200)
    const textImport = await textImportRes.json<{ originalId: string }>()

    const { photoId: origPhotoId, bytes: origPhotoBytes } = await uploadOriginalPhoto(api, aisha)
    const photoImportRes = await api.call("/api/imports", {
      as: aisha,
      method: "POST",
      ...json({ kind: "photos", photoIds: [origPhotoId] }),
    })
    expect(photoImportRes.status).toBe(200)
    const photoImport = await photoImportRes.json<{ originalId: string }>()

    // Clear import queue messages before testing export queue
    api.queued.splice(0, api.queued.length)

    // Request Data Export
    const exportTime = t0 + 10_000
    await api.clock.setTime(exportTime)
    const reqRes = await api.call("/api/me/data-exports", { as: aisha, method: "POST" })
    expect(reqRes.status).toBe(200)
    const requested = await reqRes.json<ExportViewJson>()
    expect(requested.status).toBe("queued")
    expect(requested.downloadUrl).toBeNull()

    // Queue consumer processes the export
    expect(await api.drainImportQueue()).toBe(1)

    // Notification delivered with exportId
    const notifsRes = await api.call("/api/me/notifications", { as: aisha })
    expect(notifsRes.status).toBe(200)
    const notifs = await notifsRes.json<{
      notifications: Array<{ kind: string; exportId: string | null }>
    }>()
    const exportNotif = notifs.notifications.find((n) => n.kind === "data_export_ready")
    expect(exportNotif).toBeDefined()
    expect(exportNotif?.exportId).toBe(requested.id)

    // List shows ready export with 7-day expiry
    const listRes = await api.call("/api/me/data-exports", { as: aisha })
    const list = await listRes.json<Array<ExportViewJson>>()
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({
      id: requested.id,
      status: "ready",
      expiresAt: exportTime + 7 * DAY_MS,
      downloadUrl: `/api/me/data-exports/${requested.id}/download`,
    })

    // Another Member cannot download it
    const otherRes = await api.call(list[0]!.downloadUrl!, { as: bilal })
    expect(otherRes.status).toBe(404)

    // Owner downloads and inspects the ZIP
    const dlRes = await api.call(list[0]!.downloadUrl!, { as: aisha })
    expect(dlRes.status).toBe(200)
    expect(dlRes.headers.get("content-type")).toBe("application/zip")
    const zipBytes = new Uint8Array(await dlRes.arrayBuffer())
    const entries = readZipEntries(zipBytes)

    const decodeJson = (name: string): unknown => {
      const bytes = entries.get(name)
      expect(bytes).toBeDefined()
      return JSON.parse(new TextDecoder().decode(bytes))
    }

    expect(decodeJson("profile.json")).toMatchObject({
      id: aisha,
      displayName: "Aisha Kitchen",
      country: "PK",
    })

    const recipes = await new Response(entries.get("recipes.json")).json<
      Array<{ id: string; title: string; exportState: string; purgeAt: number | null }>
    >()
    const byId = new Map(recipes.map((r) => [r.id, r]))
    expect(byId.get(published.id)).toMatchObject({ exportState: "published", purgeAt: null })
    expect(byId.get(draft.id)).toMatchObject({ exportState: "draft", purgeAt: null })
    expect(byId.get(toDelete.id)).toMatchObject({
      exportState: "recently_deleted",
      purgeAt: purgeAtOf(deleteTime),
    })

    expect(decodeJson("comments.json")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ recipeId: bilalRecipe.id, text: "Delicious!" }),
      ]),
    )

    expect(decodeJson("likes.json")).toEqual([
      expect.objectContaining({ recipeId: bilalRecipe.id }),
    ])

    expect(decodeJson("favorites.json")).toEqual([
      expect.objectContaining({ recipeId: bilalRecipe.id }),
    ])

    expect(decodeJson("groups.json")).toEqual([
      expect.objectContaining({ id: group.id, name: "Family" }),
    ])

    // Cover photo and Originals included in ZIP
    expect(entries.has(`cover-photos/${published.id}/${coverPhotoId}.jpg`)).toBe(true)
    expect(
      new TextDecoder().decode(entries.get(`originals/${textImport.originalId}/text.txt`)),
    ).toBe("1 cup flour, mix and bake.")
    expect(entries.get(`originals/${photoImport.originalId}/${origPhotoId}.jpg`)).toEqual(
      origPhotoBytes,
    )
  })

  it("rate-limits Data Export to at most once per 24 hours using the Clock", async () => {
    const api = setup()
    const t0 = 1_750_000_000_000
    await api.clock.setTime(t0)
    const aisha = await api.signUpWithGoogle({ name: "Aisha" })

    const first = await api.call("/api/me/data-exports", { as: aisha, method: "POST" })
    expect(first.status).toBe(200)

    // Immediately retrying -> 429
    const second = await api.call("/api/me/data-exports", { as: aisha, method: "POST" })
    expect(second.status).toBe(429)
    expect(await second.json()).toMatchObject({
      _tag: "ExportRateLimited",
      nextAllowedAt: t0 + DAY_MS,
    })

    // 23h 59m later -> still 429
    await api.clock.setTime(t0 + DAY_MS - 60_000)
    expect((await api.call("/api/me/data-exports", { as: aisha, method: "POST" })).status).toBe(429)

    // At 24h -> allowed again
    await api.clock.setTime(t0 + DAY_MS)
    expect((await api.call("/api/me/data-exports", { as: aisha, method: "POST" })).status).toBe(200)
  })

  it("expires download links after 7 days and daily cleanup deletes the R2 ZIP", async () => {
    const api = setup()
    const t0 = 1_750_000_000_000
    await api.clock.setTime(t0)
    const aisha = await api.signUpWithGoogle({ name: "Aisha" })

    const reqRes = await api.call("/api/me/data-exports", { as: aisha, method: "POST" })
    const { id } = await reqRes.json<ExportViewJson>()
    await api.drainImportQueue()

    const r2Key = dataExportKey(MemberId.make(aisha), DataExportId.make(id))
    expect(await env.PHOTOS.head(r2Key)).not.toBeNull()

    // Day 6: still downloadable
    await api.clock.adjust("6 days")
    expect((await api.call(`/api/me/data-exports/${id}/download`, { as: aisha })).status).toBe(200)
    await api.runDailyCleanup()
    expect(await env.PHOTOS.head(r2Key)).not.toBeNull()

    // Day 7: expired, download returns 404, daily cleanup removes R2 ZIP
    await api.clock.adjust("1 day")
    expect((await api.call(`/api/me/data-exports/${id}/download`, { as: aisha })).status).toBe(404)

    await api.runDailyCleanup()
    expect(await env.PHOTOS.head(r2Key)).toBeNull()

    const list = await (
      await api.call("/api/me/data-exports", { as: aisha })
    ).json<Array<ExportViewJson>>()
    expect(list[0]?.status).toBe("expired")
    expect(list[0]?.downloadUrl).toBeNull()
  })

  it("allows suspended Members (#44) to request, list, and download their Data Export", async () => {
    const api = setup()
    const t0 = 1_750_000_000_000
    await api.clock.setTime(t0)
    const mod = await api.signUpWithGoogle({ name: "Mod" })
    const aisha = await api.signUpWithGoogle({ name: "Aisha" })
    await makeModeratorInDb(mod)

    const recipe = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "My Dal" }),
    )

    // Suspend Aisha
    const suspendRes = await api.call(`/api/moderation/members/${aisha}/suspend`, {
      as: mod,
      method: "POST",
      ...json({ reason: "Repeated spam" }),
    })
    expect(suspendRes.status).toBe(200)

    // Normal endpoints are blocked with 403 AccountSuspended
    const meRes = await api.call("/api/me", { as: aisha })
    expect(meRes.status).toBe(403)
    expect(await meRes.json()).toMatchObject({ _tag: "AccountSuspended" })

    // Suspended Member CAN still request and download their Data Export
    const reqRes = await api.call("/api/me/data-exports", { as: aisha, method: "POST" })
    expect(reqRes.status).toBe(200)
    const { id } = await reqRes.json<ExportViewJson>()
    await api.drainImportQueue()

    const dlRes = await api.call(`/api/me/data-exports/${id}/download`, { as: aisha })
    expect(dlRes.status).toBe(200)
    const entries = readZipEntries(new Uint8Array(await dlRes.arrayBuffer()))
    const recipes = await new Response(entries.get("recipes.json")).json<Array<{ id: string }>>()
    expect(recipes.map((r) => r.id)).toContain(recipe.id)
  })
})
