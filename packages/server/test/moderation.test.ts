import { env } from "cloudflare:workers"
import { describe, expect, it } from "vitest"

import { commentOn, engagementOf, favorite, like, thread } from "./engagement.ts"
import { createGroup, joined } from "./groups.ts"
import { setup } from "./harness.ts"
import { createDraft, createPublished, publish, publishableRecipe, save } from "./recipes.ts"

const json = (body: unknown): RequestInit => ({
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
})

const makeModeratorInDb = async (memberId: string) => {
  await env.DB.prepare(
    "insert into member_profile (member_id, is_moderator) values (?, 1) on conflict(member_id) do update set is_moderator = 1",
  )
    .bind(memberId)
    .run()
}

describe("Reporting Public Recipes and Comments", () => {
  it("reports a Public Recipe with reason and optional text, without hiding it", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const sana = await api.signUpWithGoogle({ name: "Sana" })
    const recipe = await createPublished(api, aisha, "public")

    const res = await api.call(`/api/recipes/${recipe.id}/reports`, {
      as: bilal,
      method: "POST",
      ...json({ reason: "spam", details: "  Looks like an ad  " }),
    })

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      targetKind: "recipe",
      targetId: recipe.id,
      reason: "spam",
      details: "Looks like an ad",
      status: "open",
    })

    // Reporting never hides anything automatically.
    expect((await api.call(`/api/recipes/${recipe.id}`, { as: sana })).status).toBe(200)
    const feed = await (
      await api.call("/api/public-feed", { as: sana })
    ).json<{
      recipes: Array<{ recipe: { id: string } }>
    }>()
    expect(feed.recipes.map((r) => r.recipe.id)).toContain(recipe.id)

    // Author is never notified about a Report being filed.
    const aishaNotifs = await (
      await api.call("/api/me/notifications", { as: aisha })
    ).json<{
      notifications: Array<unknown>
    }>()
    expect(aishaNotifs.notifications).toHaveLength(0)
  })

  it("allows every reason (spam, abusive, illegal, other) and enforces once per item per Member", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const r1 = await createPublished(api, aisha, "public")
    const r2 = await createPublished(api, aisha, "public")
    const r3 = await createPublished(api, aisha, "public")
    const r4 = await createPublished(api, aisha, "public")

    const results = await Promise.all(
      (
        [
          [r1, "spam"],
          [r2, "abusive"],
          [r3, "illegal"],
          [r4, "other"],
        ] as const
      ).map(([recipe, reason]) =>
        api.call(`/api/recipes/${recipe.id}/reports`, {
          as: bilal,
          method: "POST",
          ...json({ reason }),
        }),
      ),
    )
    for (const res of results) expect(res.status).toBe(200)

    // Duplicate report on same Recipe by same Member is refused.
    const dup = await api.call(`/api/recipes/${r1.id}/reports`, {
      as: bilal,
      method: "POST",
      ...json({ reason: "abusive" }),
    })
    expect(dup.status).toBe(409)
    expect(await dup.json()).toMatchObject({ _tag: "AlreadyReported" })
  })

  it("refuses reporting own content, Drafts, Private or Group Recipes, and Comments on non-Public Recipes", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const group = await createGroup(api, aisha, "Family")
    await joined(api, bilal, group.inviteToken)

    const pub = await createPublished(api, aisha, "public")
    const groupRecipe = await createPublished(api, aisha, "group", publishableRecipe(), [group.id])
    const priv = await createPublished(api, aisha, "private")
    const draft = await createDraft(api, aisha, publishableRecipe())

    // Own Recipe
    const ownRecipe = await api.call(`/api/recipes/${pub.id}/reports`, {
      as: aisha,
      method: "POST",
      ...json({ reason: "spam" }),
    })
    expect(ownRecipe.status).toBe(403)
    expect(await ownRecipe.json()).toMatchObject({ _tag: "CannotReportOwnContent" })

    // Group Recipe (visible to Bilal, but not Public)
    const groupRes = await api.call(`/api/recipes/${groupRecipe.id}/reports`, {
      as: bilal,
      method: "POST",
      ...json({ reason: "spam" }),
    })
    expect(groupRes.status).toBe(422)
    expect(await groupRes.json()).toMatchObject({ _tag: "CannotReportTarget" })

    // Private Recipe and Draft (not visible to Bilal -> 404)
    expect(
      (
        await api.call(`/api/recipes/${priv.id}/reports`, {
          as: bilal,
          method: "POST",
          ...json({ reason: "spam" }),
        })
      ).status,
    ).toBe(404)
    expect(
      (
        await api.call(`/api/recipes/${draft.id}/reports`, {
          as: bilal,
          method: "POST",
          ...json({ reason: "spam" }),
        })
      ).status,
    ).toBe(404)

    // Comment on Public Recipe: own comment refused, other's allowed once
    const bilalComment = await commentOn(api, bilal, pub.id, "Nice!")
    const ownComment = await api.call(`/api/comments/${bilalComment.id}/reports`, {
      as: bilal,
      method: "POST",
      ...json({ reason: "abusive" }),
    })
    expect(ownComment.status).toBe(403)

    const reportComment = await api.call(`/api/comments/${bilalComment.id}/reports`, {
      as: aisha,
      method: "POST",
      ...json({ reason: "abusive", details: "Rude" }),
    })
    expect(reportComment.status).toBe(200)
    expect(await reportComment.json()).toMatchObject({
      targetKind: "comment",
      targetId: bilalComment.id,
      reason: "abusive",
      details: "Rude",
      status: "open",
    })

    // Duplicate comment report
    expect(
      (
        await api.call(`/api/comments/${bilalComment.id}/reports`, {
          as: aisha,
          method: "POST",
          ...json({ reason: "spam" }),
        })
      ).status,
    ).toBe(409)

    // Comment on Group Recipe -> refused
    const groupComment = await commentOn(api, aisha, groupRecipe.id, "Family note")
    const groupCommentReport = await api.call(`/api/comments/${groupComment.id}/reports`, {
      as: bilal,
      method: "POST",
      ...json({ reason: "spam" }),
    })
    expect(groupCommentReport.status).toBe(422)
    expect(await groupCommentReport.json()).toMatchObject({ _tag: "CannotReportTarget" })
  })
})

describe("Moderator role and queue", () => {
  it("restricts the queue to Moderators (set in DB or config) and keeps Moderators ordinary everywhere else", async () => {
    const api = setup({ env: { ...env, MODERATOR_EMAILS: "mod-config@example.com" } })
    const ordinary = await api.signUpWithGoogle({ name: "Bilal" })
    const dbMod = await api.signUpWithGoogle({ name: "Aisha" })
    const cfgMod = await api.signUpWithGoogle({ name: "Sana", email: "mod-config@example.com" })
    await makeModeratorInDb(dbMod)

    // Ordinary Member is refused
    expect((await api.call("/api/moderation/queue", { as: ordinary })).status).toBe(403)
    expect(await (await api.call("/api/moderation/status", { as: ordinary })).json()).toEqual({
      isModerator: false,
    })

    // DB and config Moderators can access the queue
    expect((await api.call("/api/moderation/queue", { as: dbMod })).status).toBe(200)
    expect((await api.call("/api/moderation/queue", { as: cfgMod })).status).toBe(200)
    expect(await (await api.call("/api/moderation/status", { as: dbMod })).json()).toEqual({
      isModerator: true,
    })
    expect(await (await api.call("/api/moderation/status", { as: cfgMod })).json()).toEqual({
      isModerator: true,
    })

    // Moderators look like ordinary Members everywhere else (no role field on profile)
    const profile = await (await api.call(`/api/members/${dbMod}`, { as: ordinary })).json()
    expect(profile).toEqual({
      id: dbMod,
      displayName: "Aisha",
      avatarUrl: null,
      country: null,
    })
  })

  it("dismisses a Report and notifies the reporter only", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const mod = await api.signUpWithGoogle({ name: "Moderator" })
    await makeModeratorInDb(mod)

    const recipe = await createPublished(api, aisha, "public")
    const report = await (
      await api.call(`/api/recipes/${recipe.id}/reports`, {
        as: bilal,
        method: "POST",
        ...json({ reason: "spam" }),
      })
    ).json<{ id: string }>()

    const dismissRes = await api.call(`/api/moderation/reports/${report.id}/dismiss`, {
      as: mod,
      method: "POST",
    })
    expect(dismissRes.status).toBe(200)
    expect(await dismissRes.json()).toMatchObject({ id: report.id, status: "dismissed" })

    // Content stays visible
    expect((await api.call(`/api/recipes/${recipe.id}`, { as: bilal })).status).toBe(200)

    // Reporter gets outcome notification; author gets none
    const bilalNotifs = await (
      await api.call("/api/me/notifications", { as: bilal })
    ).json<{
      notifications: Array<{ kind: string; leadActor: unknown }>
    }>()
    expect(bilalNotifs.notifications).toMatchObject([{ kind: "report_dismissed", leadActor: null }])

    const aishaNotifs = await (
      await api.call("/api/me/notifications", { as: aisha })
    ).json<{
      notifications: Array<unknown>
    }>()
    expect(aishaNotifs.notifications).toHaveLength(0)
  })
})

describe("Hiding and restoring a Recipe", () => {
  it("hides a Recipe from everyone but its owner, blocks Public, survives lifecycle transitions, and restores cleanly", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const sana = await api.signUpWithGoogle({ name: "Sana" })
    const mod = await api.signUpWithGoogle({ name: "Moderator" })
    await makeModeratorInDb(mod)

    const group = await createGroup(api, aisha, "Family")
    await joined(api, sana, group.inviteToken)

    const recipe = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Saffron Karahi" }),
      [group.id],
    )
    await favorite(api, sana, recipe.id)
    await like(api, sana, recipe.id)

    const report = await (
      await api.call(`/api/recipes/${recipe.id}/reports`, {
        as: bilal,
        method: "POST",
        ...json({ reason: "illegal", details: "Not safe" }),
      })
    ).json<{ id: string }>()

    const hideRes = await api.call(`/api/moderation/reports/${report.id}/hide`, {
      as: mod,
      method: "POST",
      ...json({ reason: "Violates community guidelines" }),
    })
    expect(hideRes.status).toBe(200)
    expect(await hideRes.json()).toMatchObject({ status: "hidden" })

    // Disappears for everyone else (other Member, Group member, Public Feed, sitemap, teaser -> 410, Favorites, Group Page)
    expect((await api.call(`/api/recipes/${recipe.id}`, { as: bilal })).status).toBe(404)
    expect((await api.call(`/api/recipes/${recipe.id}`, { as: sana })).status).toBe(404)
    expect((await api.call(`/recipes/${recipe.id}`)).status).toBe(410)

    const feed = await (
      await api.call("/api/public-feed", { as: sana })
    ).json<{
      recipes: Array<{ recipe: { id: string } }>
    }>()
    expect(feed.recipes.map((r) => r.recipe.id)).not.toContain(recipe.id)

    const sitemap = await (await api.call("/sitemap.xml")).text()
    expect(sitemap).not.toContain(recipe.id)

    const favs = await (
      await api.call("/api/me/favorites", { as: sana })
    ).json<{
      recipes: Array<{ id: string }>
    }>()
    expect(favs.recipes.map((r) => r.id)).not.toContain(recipe.id)

    const groupRecipes = await (
      await api.call(`/api/groups/${group.id}/recipes`, { as: sana })
    ).json<{ recipes: Array<{ recipe: { id: string } }> }>()
    expect(groupRecipes.recipes.map((r) => r.recipe.id)).not.toContain(recipe.id)

    // Search and live suggestions hide it from non-owners (global and group scope), while owner still finds it
    const otherSearch = await (
      await api.call("/api/search?q=Saffron", { as: sana })
    ).json<{ recipes: Array<{ recipe: { id: string } }>; totalCount: number }>()
    expect(otherSearch.recipes.map((r) => r.recipe.id)).not.toContain(recipe.id)
    expect(otherSearch.totalCount).toBe(0)

    const otherGroupSearch = await (
      await api.call(`/api/search?q=Saffron&groupId=${group.id}`, { as: sana })
    ).json<{ recipes: Array<{ recipe: { id: string } }>; totalCount: number }>()
    expect(otherGroupSearch.recipes.map((r) => r.recipe.id)).not.toContain(recipe.id)

    const otherSuggestions = await (
      await api.call("/api/search/suggestions?q=Saffron", { as: sana })
    ).json<{ count: number; recipes: Array<{ recipe: { id: string } }> }>()
    expect(otherSuggestions.count).toBe(0)
    expect(otherSuggestions.recipes.map((r) => r.recipe.id)).not.toContain(recipe.id)

    const ownerSearch = await (
      await api.call("/api/search?q=Saffron", { as: aisha })
    ).json<{ recipes: Array<{ recipe: { id: string } }> }>()
    expect(ownerSearch.recipes.map((r) => r.recipe.id)).toContain(recipe.id)

    // Owner still sees it with the reason
    const ownerView = await (
      await api.call(`/api/recipes/${recipe.id}`, { as: aisha })
    ).json<{
      recipe: {
        id: string
        version: number
        moderatorHiddenAt: number | null
        moderatorHideReason: string | null
      }
    }>()
    expect(ownerView.recipe.moderatorHiddenAt).not.toBeNull()
    expect(ownerView.recipe.moderatorHideReason).toBe("Violates community guidelines")

    // Owner can still edit it
    const editedRes = await save(
      api,
      aisha,
      { id: recipe.id, version: ownerView.recipe.version },
      publishableRecipe({ title: "Edited Karahi" }),
    )
    expect(editedRes.status).toBe(200)
    const edited = await editedRes.json<{
      id: string
      version: number
      title: string
      moderatorHideReason: string | null
    }>()
    expect(edited.title).toBe("Edited Karahi")
    expect(edited.moderatorHideReason).toBe("Violates community guidelines")

    // Owner can move it between Private and Group, never Public
    const movedPrivateRes = await publish(api, aisha, edited, "private")
    expect(movedPrivateRes.status).toBe(200)
    const movedPrivate = await movedPrivateRes.json<{
      id: string
      version: number
      visibility: string
      moderatorHideReason: string | null
    }>()
    expect(movedPrivate.visibility).toBe("private")
    expect(movedPrivate.moderatorHideReason).toBe("Violates community guidelines")

    const movedGroupRes = await publish(api, aisha, movedPrivate, "group", [group.id])
    expect(movedGroupRes.status).toBe(200)
    const movedGroup = await movedGroupRes.json<{
      id: string
      version: number
      visibility: string
      moderatorHideReason: string | null
    }>()
    expect(movedGroup.visibility).toBe("group")
    expect(movedGroup.moderatorHideReason).toBe("Violates community guidelines")

    const tryPublic = await api.call(`/api/recipes/${recipe.id}/publish`, {
      as: aisha,
      method: "POST",
      ...json({ baseVersion: movedGroup.version, visibility: "public", groupIds: [] }),
    })
    expect(tryPublic.status).toBe(403)
    expect(await tryPublic.json()).toMatchObject({ _tag: "RecipeHiddenByModerator" })

    // Reporter got outcome notification; author got hidden notification without reporter identity
    const bilalNotifs = await (
      await api.call("/api/me/notifications", { as: bilal })
    ).json<{
      notifications: Array<{ kind: string; leadActor: unknown }>
    }>()
    expect(bilalNotifs.notifications).toMatchObject([{ kind: "report_actioned", leadActor: null }])

    const aishaNotifs = await (
      await api.call("/api/me/notifications", { as: aisha })
    ).json<{
      notifications: Array<{ kind: string; leadActor: unknown; recipeId: string | null }>
    }>()
    const hiddenNotif = aishaNotifs.notifications.find((n) => n.kind === "recipe_hidden")
    expect(hiddenNotif).toBeDefined()
    expect(hiddenNotif?.leadActor).toBeNull()

    // Hide survives unpublish, delete and restore
    const unpublished = await (
      await api.call(`/api/recipes/${recipe.id}/unpublish`, { as: aisha, method: "POST" })
    ).json<{ moderatorHideReason: string | null }>()
    expect(unpublished.moderatorHideReason).toBe("Violates community guidelines")

    await api.call(`/api/recipes/${recipe.id}`, { as: aisha, method: "DELETE" })
    const restoredByOwner = await (
      await api.call(`/api/recipes/${recipe.id}/restore`, { as: aisha, method: "POST" })
    ).json<{ version: number; moderatorHideReason: string | null }>()
    expect(restoredByOwner.moderatorHideReason).toBe("Violates community guidelines")

    // Moderator restores the Recipe -> owner can publish Public again and gets restored notification
    const modRestore = await api.call(`/api/moderation/reports/${report.id}/restore`, {
      as: mod,
      method: "POST",
    })
    expect(modRestore.status).toBe(200)
    expect(await modRestore.json()).toMatchObject({ status: "restored" })

    const afterModRestore = await (
      await api.call(`/api/recipes/${recipe.id}`, { as: aisha })
    ).json<{
      recipe: {
        version: number
        moderatorHiddenAt: number | null
        moderatorHideReason: string | null
      }
    }>()
    expect(afterModRestore.recipe.moderatorHiddenAt).toBeNull()
    expect(afterModRestore.recipe.moderatorHideReason).toBeNull()

    const republishedPublicRes = await publish(
      api,
      aisha,
      { id: recipe.id, version: afterModRestore.recipe.version },
      "public",
    )
    expect(republishedPublicRes.status).toBe(200)
    const republishedPublic = await republishedPublicRes.json<{ visibility: string }>()
    expect(republishedPublic.visibility).toBe("public")
    expect((await api.call(`/api/recipes/${recipe.id}`, { as: sana })).status).toBe(200)

    const aishaNotifsAfter = await (
      await api.call("/api/me/notifications", { as: aisha })
    ).json<{
      notifications: Array<{ kind: string; leadActor: unknown }>
    }>()
    expect(aishaNotifsAfter.notifications.some((n) => n.kind === "recipe_restored")).toBe(true)
  })
})

describe("Hiding and restoring a Comment", () => {
  it("shows the deleted placeholder to others and the reason to its author, then restores cleanly", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const sana = await api.signUpWithGoogle({ name: "Sana" })
    const mod = await api.signUpWithGoogle({ name: "Moderator" })
    await makeModeratorInDb(mod)

    const recipe = await createPublished(api, aisha, "public")
    const comment = await commentOn(api, bilal, recipe.id, "Unkind remark")
    await commentOn(api, sana, recipe.id, "Please be nice", comment.id)

    const report = await (
      await api.call(`/api/comments/${comment.id}/reports`, {
        as: sana,
        method: "POST",
        ...json({ reason: "abusive" }),
      })
    ).json<{ id: string }>()

    const hideRes = await api.call(`/api/moderation/reports/${report.id}/hide`, {
      as: mod,
      method: "POST",
      ...json({ reason: "Harassment" }),
    })
    expect(hideRes.status).toBe(200)

    // Non-author sees the deleted placeholder without reason
    const sanaThread = await thread(api, sana, recipe.id)
    expect(sanaThread[0]).toMatchObject({
      id: comment.id,
      deleted: true,
      author: null,
      text: null,
      hiddenReason: null,
    })

    // Author sees the deleted placeholder AND why
    const bilalThread = await thread(api, bilal, recipe.id)
    expect(bilalThread[0]).toMatchObject({
      id: comment.id,
      deleted: true,
      author: null,
      text: null,
      hiddenReason: "Harassment",
    })

    // Comment count excludes the hidden comment (only Sana's reply counts)
    expect(await engagementOf(api, aisha, recipe.id)).toMatchObject({ commentCount: 1 })

    // Reporter gets outcome notification; author gets hidden notification without reporter identity
    const sanaNotifs = await (
      await api.call("/api/me/notifications", { as: sana })
    ).json<{
      notifications: Array<{ kind: string; leadActor: unknown }>
    }>()
    expect(sanaNotifs.notifications.some((n) => n.kind === "report_actioned")).toBe(true)

    const bilalNotifs = await (
      await api.call("/api/me/notifications", { as: bilal })
    ).json<{
      notifications: Array<{ kind: string; leadActor: unknown }>
    }>()
    const commentHidden = bilalNotifs.notifications.find((n) => n.kind === "comment_hidden")
    expect(commentHidden).toBeDefined()
    expect(commentHidden?.leadActor).toBeNull()

    // Moderator restores the comment -> text returns and author is notified
    const restoreRes = await api.call(`/api/moderation/reports/${report.id}/restore`, {
      as: mod,
      method: "POST",
    })
    expect(restoreRes.status).toBe(200)

    const restoredThread = await thread(api, sana, recipe.id)
    expect(restoredThread[0]).toMatchObject({
      id: comment.id,
      deleted: false,
      text: "Unkind remark",
      hiddenReason: null,
    })
    expect(await engagementOf(api, aisha, recipe.id)).toMatchObject({ commentCount: 2 })

    const bilalNotifsAfter = await (
      await api.call("/api/me/notifications", { as: bilal })
    ).json<{
      notifications: Array<{ kind: string }>
    }>()
    expect(bilalNotifsAfter.notifications.some((n) => n.kind === "comment_restored")).toBe(true)
  })
})

describe("Account suspension", () => {
  it("suspends a Member, hides their content from others, and returns the reason and 30-day removal date on sign-in", async () => {
    const api = setup()
    const t0 = Date.UTC(2027, 0, 1)
    await api.clock.setTime(t0)

    const aisha = await api.signUpWithGoogle({ name: "Aisha" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const mod = await api.signUpWithGoogle({ name: "Moderator" })
    await makeModeratorInDb(mod)

    const recipe = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Cardamom Karahi" }),
    )

    // Moderator cannot suspend themselves
    const selfSuspend = await api.call(`/api/moderation/members/${mod}/suspend`, {
      as: mod,
      method: "POST",
      ...json({ reason: "Oops" }),
    })
    expect(selfSuspend.status).toBe(422)

    // Suspend Aisha
    const suspendRes = await api.call(`/api/moderation/members/${aisha}/suspend`, {
      as: mod,
      method: "POST",
      ...json({ reason: "Repeated spam" }),
    })
    expect(suspendRes.status).toBe(200)
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000
    expect(await suspendRes.json()).toEqual({
      memberId: aisha,
      reason: "Repeated spam",
      suspendedAt: t0,
      removeAt: t0 + thirtyDaysMs,
    })

    // Suspended Member sees the reason and 30-day removal date when accessing /api/me (sign-in)
    const meRes = await api.call("/api/me", { as: aisha })
    expect(meRes.status).toBe(403)
    expect(await meRes.json()).toEqual({
      _tag: "AccountSuspended",
      reason: "Repeated spam",
      suspendedAt: t0,
      removeAt: t0 + thirtyDaysMs,
    })

    // Suspended Member's Recipes and Profile disappear for everyone else
    expect((await api.call(`/api/recipes/${recipe.id}`, { as: bilal })).status).toBe(404)
    expect((await api.call(`/recipes/${recipe.id}`)).status).toBe(410)
    expect((await api.call(`/api/members/${aisha}`, { as: bilal })).status).toBe(404)

    const feed = await (
      await api.call("/api/public-feed", { as: bilal })
    ).json<{
      recipes: Array<{ recipe: { id: string } }>
    }>()
    expect(feed.recipes.map((r) => r.recipe.id)).not.toContain(recipe.id)

    const search = await (
      await api.call("/api/search?q=Cardamom", { as: bilal })
    ).json<{ recipes: Array<{ recipe: { id: string } }>; totalCount: number }>()
    expect(search.recipes.map((r) => r.recipe.id)).not.toContain(recipe.id)
    expect(search.totalCount).toBe(0)

    const suggestions = await (
      await api.call("/api/search/suggestions?q=Cardamom", { as: bilal })
    ).json<{
      count: number
      recipes: Array<{ recipe: { id: string } }>
      people: Array<{ id: string }>
    }>()
    expect(suggestions.count).toBe(0)
    expect(suggestions.recipes.map((r) => r.recipe.id)).not.toContain(recipe.id)
    expect(suggestions.people.map((p) => p.id)).not.toContain(aisha)
  })
})
