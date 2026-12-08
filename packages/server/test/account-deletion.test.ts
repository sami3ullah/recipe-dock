import { env } from "cloudflare:workers"
import { describe, expect, it } from "vitest"

import {
  accountEraseAt,
  coverPhotoKey,
  dataExportKey,
  DataExportId,
  MemberId,
  originalPhotoKey,
  PhotoId,
} from "@recipe-dock/domain"

import { commentOn, engagementOf, favorite, like, thread } from "./engagement.ts"
import { createGroup, joined } from "./groups.ts"
import { setup } from "./harness.ts"
import { jpeg, type UploadTargetJson, uploadAsBrowser, uploadCoverPhoto } from "./photos.ts"
import { createDraft, createPublished, json, publishableRecipe } from "./recipes.ts"

const makeModeratorInDb = async (memberId: string) => {
  await env.DB.prepare(
    "insert into member_profile (member_id, is_moderator) values (?, 1) on conflict(member_id) do update set is_moderator = 1",
  )
    .bind(memberId)
    .run()
}

const uploadOriginalPhoto = async (api: ReturnType<typeof setup>, as: string) => {
  const bytes = jpeg(4_096)
  const req = await api.call("/api/photos/originals", {
    as,
    method: "POST",
    ...json({ contentType: "image/jpeg", size: bytes.byteLength }),
  })
  const { photoId, upload } = await req.json<{ photoId: string; upload: UploadTargetJson }>()
  expect(await uploadAsBrowser(upload, bytes)).toBe(200)
  await api.call(`/api/photos/originals/${photoId}/confirm`, { as, method: "POST" })
  return photoId
}

describe("Account Deletion", () => {
  it("requires typing 'delete' and revokes sessions immediately", async () => {
    const api = setup({ sessions: "real" })
    const t0 = 1_750_000_000_000
    await api.clock.setTime(t0)

    const signInRes = await api.call("/api/auth/test/sign-in", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-test-signin-secret": env.TEST_SIGNIN_SECRET,
      },
      body: JSON.stringify({
        sub: "del-session-sub",
        name: "Aisha",
        email: "del-session@example.com",
      }),
    })
    expect(signInRes.status).toBe(200)
    const cookie = signInRes.headers.get("set-cookie")?.split(";")[0] ?? ""
    expect(cookie).toContain("session_token")

    // Wrong confirmation -> 422
    const bad = await api.call("/api/me/delete-account", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ confirmation: "remove" }),
    })
    expect(bad.status).toBe(422)

    // Typing "delete" succeeds and revokes the session immediately
    const ok = await api.call("/api/me/delete-account", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ confirmation: "delete" }),
    })
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({
      deletionScheduledAt: t0,
      eraseAt: accountEraseAt(t0),
    })

    // Existing session cookie is now rejected (401 NotSignedIn)
    const after = await api.call("/api/me", { headers: { cookie } })
    expect(after.status).toBe(401)
  })

  it("hides all content immediately, hands over Group Admin to longest-standing member, deletes solo Groups, and restores everything except Group Admin within 30 days", async () => {
    const api = setup()
    const t0 = 1_750_000_000_000
    await api.clock.setTime(t0)

    const aisha = await api.signUpWithGoogle({ name: "Aisha" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const carol = await api.signUpWithGoogle({ name: "Carol" })

    // Shared Group: Aisha is Admin, Bilal joined before Carol
    const sharedGroup = await createGroup(api, aisha, "Family Kitchen")
    await api.clock.setTime(t0 + 1_000)
    await joined(api, bilal, sharedGroup.inviteToken)
    await api.clock.setTime(t0 + 2_000)
    await joined(api, carol, sharedGroup.inviteToken)

    // Solo Group: Aisha is the only member
    const soloGroup = await createGroup(api, aisha, "Just Me")

    // Recipes
    const pubRecipe = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Aisha Biryani" }),
    )
    const grpRecipe = await createPublished(
      api,
      aisha,
      "group",
      publishableRecipe({ title: "Family Haleem" }),
      [sharedGroup.id],
    )
    const soloRecipe = await createPublished(
      api,
      aisha,
      "group",
      publishableRecipe({ title: "Solo Chaat" }),
      [soloGroup.id],
    )

    // Comments on Bilal's Public Recipe
    const bilalRecipe = await createPublished(api, bilal, "public")
    const aishaTopWithReply = await commentOn(api, aisha, bilalRecipe.id, "Great recipe!")
    await commentOn(api, bilal, bilalRecipe.id, "Thanks Aisha!", aishaTopWithReply.id)
    await commentOn(api, aisha, bilalRecipe.id, "Unreplied comment")

    // Aisha starts Account Deletion
    const deleteAt = t0 + 10_000
    await api.clock.setTime(deleteAt)
    const delRes = await api.call("/api/me/delete-account", {
      as: aisha,
      method: "POST",
      ...json({ confirmation: "delete" }),
    })
    expect(delRes.status).toBe(200)

    // 1. Aisha's content is hidden from everyone immediately
    expect((await api.call(`/api/recipes/${pubRecipe.id}`, { as: bilal })).status).toBe(404)
    expect((await api.call(`/api/recipes/${grpRecipe.id}`, { as: bilal })).status).toBe(404)
    expect((await api.call(`/api/members/${aisha}`, { as: bilal })).status).toBe(404)

    // Logged-out teaser returns 410 Gone (was Public, now hidden)
    const teaserRes = await api.call(`/recipes/${pubRecipe.id}`)
    expect(teaserRes.status).toBe(410)

    // Hidden from Public Feed, Group Page, and Search
    const feed = await (
      await api.call("/api/public-feed", { as: bilal })
    ).json<{
      recipes: Array<{ recipe: { id: string } }>
    }>()
    expect(feed.recipes.map((r) => r.recipe.id)).not.toContain(pubRecipe.id)

    const groupPage = await (
      await api.call(`/api/groups/${sharedGroup.id}/recipes`, { as: bilal })
    ).json<{
      recipes: Array<{ recipe: { id: string } }>
    }>()
    expect(groupPage.recipes.map((r) => r.recipe.id)).not.toContain(grpRecipe.id)

    const search = await (
      await api.call("/api/search?q=Biryani", { as: bilal })
    ).json<{
      recipes: Array<{ id: string }>
    }>()
    expect(search.recipes.map((r) => r.id)).not.toContain(pubRecipe.id)

    // Comments hidden: unreplied disappears, replied-to becomes placeholder
    const hiddenThread = await thread(api, bilal, bilalRecipe.id)
    expect(hiddenThread).toHaveLength(1)
    expect(hiddenThread[0]).toMatchObject({
      id: aishaTopWithReply.id,
      deleted: true,
      author: null,
      text: null,
    })
    expect(hiddenThread[0]?.replies).toHaveLength(1)

    // 2. Group Admin handed over at once to Bilal (longest-standing member) with Notification
    const groupDetail = await (
      await api.call(`/api/groups/${sharedGroup.id}`, { as: bilal })
    ).json<{
      adminId: string
      members: Array<{ member: { id: string } }>
    }>()
    expect(groupDetail.adminId).toBe(bilal)
    expect(groupDetail.members.map((m) => m.member.id)).not.toContain(aisha)

    const bilalNotifs = await (
      await api.call("/api/me/notifications", { as: bilal })
    ).json<{
      notifications: Array<{ kind: string; groupId: string | null }>
    }>()
    expect(bilalNotifs.notifications).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "group_admin", groupId: sharedGroup.id }),
      ]),
    )

    // 3. Solo Group deleted immediately
    const soloRow = await env.DB.prepare("select id from groups where id = ?")
      .bind(soloGroup.id)
      .first()
    expect(soloRow).toBeNull()

    // 4. Signing in within 30 days returns 403 AccountPendingDeletion -> Restore brings everything back except Group Admin
    await api.clock.adjust("15 days")
    const mePending = await api.call("/api/me", { as: aisha })
    expect(mePending.status).toBe(403)
    expect(await mePending.json()).toMatchObject({
      _tag: "AccountPendingDeletion",
      deletionScheduledAt: deleteAt,
      eraseAt: accountEraseAt(deleteAt),
    })

    const restoreRes = await api.call("/api/me/restore-account", { as: aisha, method: "POST" })
    expect(restoreRes.status).toBe(200)
    expect(await restoreRes.json()).toMatchObject({ id: aisha })

    // Everything is back!
    expect((await api.call(`/api/recipes/${pubRecipe.id}`, { as: bilal })).status).toBe(200)
    expect((await api.call(`/api/recipes/${grpRecipe.id}`, { as: bilal })).status).toBe(200)
    expect((await api.call(`/api/members/${aisha}`, { as: bilal })).status).toBe(200)
    const restoredThread = await thread(api, bilal, bilalRecipe.id)
    expect(restoredThread).toHaveLength(2)
    expect(restoredThread[0]).toMatchObject({
      id: aishaTopWithReply.id,
      deleted: false,
      text: "Great recipe!",
    })

    // Solo Group's recipe became Private and stayed Published
    const soloRecipeDetail = await (
      await api.call(`/api/recipes/${soloRecipe.id}`, { as: aisha })
    ).json<{
      recipe: { state: string; visibility: string; groupIds: Array<string> }
    }>()
    expect(soloRecipeDetail.recipe).toMatchObject({
      state: "published",
      visibility: "private",
      groupIds: [],
    })

    // Still a member of Family Kitchen, but Bilal remains Group Admin
    const restoredGroup = await (
      await api.call(`/api/groups/${sharedGroup.id}`, { as: aisha })
    ).json<{
      adminId: string
      members: Array<{ member: { id: string } }>
    }>()
    expect(restoredGroup.adminId).toBe(bilal)
    expect(restoredGroup.members.map((m) => m.member.id)).toContain(aisha)
  })

  it("fully erases everything after 30 days in daily cleanup while keeping replied-to Comment placeholders and open Reports as 'deleted Member'", async () => {
    const api = setup()
    const t0 = 1_750_000_000_000
    await api.clock.setTime(t0)

    const mod = await api.signUpWithGoogle({ name: "Mod" })
    const aisha = await api.signUpWithGoogle({ name: "Aisha" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    await makeModeratorInDb(mod)

    // Recipes (Published with Cover Photo, Draft, Recently Deleted)
    const coverPhotoId = await uploadCoverPhoto(api, aisha)
    const pubRecipe = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Aisha Pulao", coverPhotoId }),
    )
    const draftRecipe = await createDraft(api, aisha, publishableRecipe({ title: "Aisha Draft" }))
    const deletedRecipe = await createDraft(
      api,
      aisha,
      publishableRecipe({ title: "Aisha Deleted" }),
    )
    await api.call(`/api/recipes/${deletedRecipe.id}`, { as: aisha, method: "DELETE" })

    // Original photo in R2
    const origPhotoId = await uploadOriginalPhoto(api, aisha)
    await api.call("/api/imports", {
      as: aisha,
      method: "POST",
      ...json({ kind: "photos", photoIds: [origPhotoId] }),
    })

    // Data Export ZIP in R2
    api.queued.splice(0, api.queued.length)
    const exportReq = await api.call("/api/me/data-exports", { as: aisha, method: "POST" })
    const { id: exportId } = await exportReq.json<{ id: string }>()
    await api.drainImportQueue()

    // Bilal's Public Recipes for engagement & reports
    const bilalRecipe1 = await createPublished(api, bilal, "public")
    const bilalRecipe2 = await createPublished(api, bilal, "public")

    await like(api, aisha, bilalRecipe1.id)
    await favorite(api, aisha, bilalRecipe1.id)

    // Comments by Aisha on Bilal's Recipe:
    // 1. Top-level WITH reply from Bilal -> must become placeholder
    const repliedTop = await commentOn(api, aisha, bilalRecipe1.id, "Top with reply")
    const bilalReply = await commentOn(api, bilal, bilalRecipe1.id, "Bilal reply", repliedTop.id)
    // 2. Top-level WITHOUT reply -> must be erased
    const soloTop = await commentOn(api, aisha, bilalRecipe1.id, "Solo top comment")

    // Reports:
    // A. Open Report made BY Aisha against bilalRecipe1 -> stays open with reporter: null
    const openReportByAisha = await (
      await api.call(`/api/recipes/${bilalRecipe1.id}/reports`, {
        as: aisha,
        method: "POST",
        ...json({ reason: "spam", details: "Keep this open" }),
      })
    ).json<{ id: string }>()

    // B. Closed (dismissed) Report made BY Aisha against bilalRecipe2 -> must be deleted
    const closedReportByAisha = await (
      await api.call(`/api/recipes/${bilalRecipe2.id}/reports`, {
        as: aisha,
        method: "POST",
        ...json({ reason: "spam" }),
      })
    ).json<{ id: string }>()
    expect(
      (
        await api.call(`/api/moderation/reports/${closedReportByAisha.id}/dismiss`, {
          as: mod,
          method: "POST",
        })
      ).status,
    ).toBe(200)

    // C. Open Report made BY Bilal against Aisha's comment -> must close
    const reportAgainstAishaComment = await (
      await api.call(`/api/comments/${soloTop.id}/reports`, {
        as: bilal,
        method: "POST",
        ...json({ reason: "abusive" }),
      })
    ).json<{ id: string }>()

    // D. Open Report made BY Bilal against Aisha's Public Recipe -> gone/closed when recipe erased
    const reportAgainstAishaRecipe = await (
      await api.call(`/api/recipes/${pubRecipe.id}/reports`, {
        as: bilal,
        method: "POST",
        ...json({ reason: "spam" }),
      })
    ).json<{ id: string }>()

    // Start Account Deletion
    expect(
      (
        await api.call("/api/me/delete-account", {
          as: aisha,
          method: "POST",
          ...json({ confirmation: "delete" }),
        })
      ).status,
    ).toBe(200)

    // Day 29: daily cleanup does NOT erase Aisha yet
    await api.clock.adjust("29 days")
    await api.runDailyCleanup()
    expect(
      await env.DB.prepare("select id from user where id = ?").bind(aisha).first(),
    ).not.toBeNull()

    // Day 30: daily cleanup erases Aisha completely
    await api.clock.adjust("1 day")
    await api.runDailyCleanup()

    // User row gone
    expect(await env.DB.prepare("select id from user where id = ?").bind(aisha).first()).toBeNull()

    // All Recipes (all states) gone
    const remainingRecipes = await env.DB.prepare("select id from recipe where owner_id = ?")
      .bind(aisha)
      .all()
    expect(remainingRecipes.results).toHaveLength(0)
    expect(
      await env.DB.prepare("select id from recipe where id = ?").bind(draftRecipe.id).first(),
    ).toBeNull()

    // R2 objects (Cover Photo, Original photo, Data Export ZIP) all gone
    expect(
      await env.PHOTOS.head(
        coverPhotoKey(MemberId.make(aisha), PhotoId.make(coverPhotoId), "large"),
      ),
    ).toBeNull()
    expect(
      await env.PHOTOS.head(
        coverPhotoKey(MemberId.make(aisha), PhotoId.make(coverPhotoId), "small"),
      ),
    ).toBeNull()
    expect(
      await env.PHOTOS.head(originalPhotoKey(MemberId.make(aisha), PhotoId.make(origPhotoId))),
    ).toBeNull()
    expect(
      await env.PHOTOS.head(dataExportKey(MemberId.make(aisha), DataExportId.make(exportId))),
    ).toBeNull()

    // Likes & Favorites erased
    const eng = await engagementOf(api, bilal, bilalRecipe1.id)
    expect(eng.likeCount).toBe(0)

    // Comments: repliedTop stays as placeholder with Bilal's reply; soloTop is gone
    const finalThread = await thread(api, bilal, bilalRecipe1.id)
    expect(finalThread).toHaveLength(1)
    expect(finalThread[0]).toMatchObject({
      id: repliedTop.id,
      deleted: true,
      author: null,
      text: null,
    })
    expect(finalThread[0]?.replies.map((r) => r.id)).toEqual([bilalReply.id])

    // Reports check via Moderator queue (all)
    const queue = await (
      await api.call("/api/moderation/queue?status=all", { as: mod })
    ).json<
      Array<{
        report: { id: string; status: string; reporterId: string | null }
        reporter: unknown
      }>
    >()

    // Open Report by Aisha stays open with reporter: null ("deleted Member")
    const keptOpen = queue.find((q) => q.report.id === openReportByAisha.id)
    expect(keptOpen).toBeDefined()
    expect(keptOpen?.report.status).toBe("open")
    expect(keptOpen?.report.reporterId).toBeNull()
    expect(keptOpen?.reporter).toBeNull()

    // Closed Report by Aisha is deleted
    expect(queue.find((q) => q.report.id === closedReportByAisha.id)).toBeUndefined()

    // Report against Aisha's comment is closed (dismissed)
    const closedAgainstComment = queue.find((q) => q.report.id === reportAgainstAishaComment.id)
    expect(closedAgainstComment).toBeDefined()
    expect(closedAgainstComment?.report.status).toBe("dismissed")

    // Report against Aisha's recipe is gone (no longer open)
    expect(queue.find((q) => q.report.id === reportAgainstAishaRecipe.id)).toBeUndefined()
  })
})
