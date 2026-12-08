import { Effect } from "effect"
import { describe, expect, it } from "vitest"

import { AiBudgetExhausted, AiReadFailed } from "@recipe-dock/domain"

import { isBudgetExhaustedError } from "../src/imports/ai-reader-workers.ts"
import { setup } from "./harness.ts"
import { jpeg, type UploadTargetJson, uploadAsBrowser } from "./photos.ts"
import { json } from "./recipes.ts"

const validRecipeJson = (title = "Nani's Biryani") =>
  JSON.stringify({
    isRecipe: true,
    recipes: [
      {
        title,
        description: "Fragrant layered rice",
        yieldCount: 6,
        yieldNoun: "servings",
        totalTimeMinutes: 75,
        ingredients: [
          {
            section: "For the rice",
            name: "basmati rice",
            originalName: null,
            englishName: null,
            quantity: "2",
            unit: "cups",
            note: "soaked",
            optional: false,
          },
          {
            section: "For the masala",
            name: "kalonji",
            originalName: "kalonji",
            englishName: "nigella seeds",
            quantity: "1",
            unit: "tsp",
            note: null,
            optional: false,
          },
        ],
        steps: [
          { text: "Parboil the basmati rice until 70% cooked.", ingredientIndices: [0] },
          { text: "Layer with the masala and steam.", ingredientIndices: [0, 1] },
        ],
        tips: [{ kind: "dont", text: "Don't overcook the rice.", appliesToStep: 1 }],
        suggestedTags: ["festive", "spicy"],
      },
    ],
  })

interface ImportViewJson {
  readonly id: string
  readonly originalId: string
  readonly originalKind: "text" | "photos"
  readonly photoCount: number
  readonly status: string
  readonly retryAfter: number | null
  readonly recipeIds: ReadonlyArray<string>
  readonly suggestedTags: ReadonlyArray<string>
}

const uploadOriginalPhoto = async (
  api: ReturnType<typeof setup>,
  as: string,
  size = 64_000,
): Promise<string> => {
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
  return photoId
}

describe("Workers AI budget exhaustion detection", () => {
  it("recognizes Workers AI error 3036 and HTTP 429", () => {
    expect(isBudgetExhaustedError(new Error("Workers AI error 3036: daily limit reached"))).toBe(
      true,
    )
    expect(isBudgetExhaustedError({ status: 429 })).toBe(true)
    expect(isBudgetExhaustedError({ errors: [{ code: 3036, message: "limit" }] })).toBe(true)
    expect(isBudgetExhaustedError(new Error("500 internal error"))).toBe(false)
  })
})

describe("Import API and Queue consumer", () => {
  it("imports pasted text into an English Draft with Original attached and an Import-done Notification", async () => {
    const api = setup({
      aiReader: () => Effect.succeed(validRecipeJson("Nani's Biryani")),
    })
    const alice = await api.signUpWithGoogle({ name: "Alice" })
    const bob = await api.signUpWithGoogle({ name: "Bob" })

    const createRes = await api.call("/api/imports", {
      as: alice,
      method: "POST",
      ...json({ kind: "text", text: "2 cups basmati rice, 1 tsp kalonji. Layer and steam." }),
    })
    expect(createRes.status).toBe(200)
    const created = await createRes.json<ImportViewJson>()
    expect(created.status).toBe("queued")
    expect(created.originalKind).toBe("text")

    // Active imports list shows it while queued
    const listBefore = await api.call("/api/me/imports", { as: alice })
    expect((await listBefore.json<Array<ImportViewJson>>()).map((i) => i.id)).toContain(created.id)

    // Run queue consumer
    expect(await api.drainImportQueue()).toBe(1)

    // Status is now done with 1 Draft
    const afterRes = await api.call(`/api/imports/${created.id}`, { as: alice })
    expect(afterRes.status).toBe(200)
    const after = await afterRes.json<ImportViewJson>()
    expect(after.status).toBe("done")
    expect(after.recipeIds).toHaveLength(1)
    expect(after.suggestedTags).toEqual(["festive", "spicy"])

    // Draft is readable by owner with Original and suggestedImportTags, tags not applied
    const draftId = after.recipeIds[0]!
    const recipeRes = await api.call(`/api/recipes/${draftId}`, { as: alice })
    expect(recipeRes.status).toBe(200)
    const detail = await recipeRes.json<{
      recipe: {
        title: string
        state: string
        totalTime: number | null
        tags: ReadonlyArray<string>
        ingredients: ReadonlyArray<{ name: string }>
        steps: ReadonlyArray<{ tips: ReadonlyArray<{ kind: string; text: string }> }>
        originalId: string | null
      }
      original: { id: string; kind: string; text: string | null } | null
      suggestedImportTags: ReadonlyArray<string>
    }>()
    expect(detail.recipe.title).toBe("Nani's Biryani")
    expect(detail.recipe.state).toBe("draft")
    expect(detail.recipe.totalTime).toBe(120)
    expect(detail.recipe.tags).toEqual([])
    expect(detail.recipe.ingredients[1]?.name).toBe("kalonji (nigella seeds)")
    expect(detail.recipe.steps[0]?.tips[0]?.kind).toBe("warning")
    expect(detail.original?.id).toBe(created.originalId)
    expect(detail.original?.text).toContain("basmati rice")
    expect(detail.suggestedImportTags).toEqual(["festive", "spicy"])

    // Bob cannot see Alice's Original or Import
    expect((await api.call(`/api/originals/${created.originalId}`, { as: bob })).status).toBe(404)
    expect((await api.call(`/api/imports/${created.id}`, { as: bob })).status).toBe(404)

    // Import-done Notification created for Alice
    const notifRes = await api.call("/api/me/notifications", { as: alice })
    expect(notifRes.status).toBe(200)
    const notifPage = await notifRes.json<{
      notifications: ReadonlyArray<{
        kind: string
        recipeId: string | null
        targetTitle: string | null
      }>
    }>()
    expect(notifPage.notifications[0]).toMatchObject({
      kind: "import_done",
      recipeId: draftId,
      targetTitle: "Nani's Biryani",
    })
  })

  it("imports 1-5 uploaded photos, serves Original photos owner-only, supports delete and Import again", async () => {
    let seenPhotoCount = 0
    const api = setup({
      aiReader: (input) => {
        if (input.kind === "photos") seenPhotoCount = input.photos.length
        return Effect.succeed(validRecipeJson("Photo Biryani"))
      },
    })
    const alice = await api.signUpWithGoogle({ name: "Alice" })
    const bob = await api.signUpWithGoogle({ name: "Bob" })

    const p1 = await uploadOriginalPhoto(api, alice)
    const p2 = await uploadOriginalPhoto(api, alice)

    const createRes = await api.call("/api/imports", {
      as: alice,
      method: "POST",
      ...json({ kind: "photos", photoIds: [p1, p2] }),
    })
    expect(createRes.status).toBe(200)
    const imp = await createRes.json<ImportViewJson>()
    expect(imp.originalKind).toBe("photos")
    expect(imp.photoCount).toBe(2)

    await api.drainImportQueue()
    expect(seenPhotoCount).toBe(2)

    // Owner can stream the Original photo; non-owner gets 404
    const photoRes = await api.call(`/api/originals/${imp.originalId}/photos/${p1}`, { as: alice })
    expect(photoRes.status).toBe(200)
    expect(photoRes.headers.get("content-type")).toBe("image/jpeg")
    expect(
      (await api.call(`/api/originals/${imp.originalId}/photos/${p1}`, { as: bob })).status,
    ).toBe(404)

    // "Import again" starts a fresh Import reusing the same Original
    const againRes = await api.call(`/api/originals/${imp.originalId}/import-again`, {
      as: alice,
      method: "POST",
    })
    expect(againRes.status).toBe(200)
    const again = await againRes.json<ImportViewJson>()
    expect(again.id).not.toBe(imp.id)
    expect(again.originalId).toBe(imp.originalId)
    expect(again.status).toBe("queued")
    await api.drainImportQueue()
    const againDone = await (
      await api.call(`/api/imports/${again.id}`, { as: alice })
    ).json<ImportViewJson>()
    expect(againDone.status).toBe("done")

    // Owner deletes the Original -> photo gone and detached from Draft
    const delRes = await api.call(`/api/originals/${imp.originalId}`, {
      as: alice,
      method: "DELETE",
    })
    expect(delRes.status).toBe(204)
    expect((await api.call(`/api/originals/${imp.originalId}`, { as: alice })).status).toBe(404)
    const draftAfter = await (
      await api.call(`/api/recipes/${againDone.recipeIds[0]}`, { as: alice })
    ).json<{ original: unknown }>()
    expect(draftAfter.original).toBeNull()
  })

  it("retries quietly on invalid JSON and succeeds on a later attempt", async () => {
    let calls = 0
    const api = setup({
      aiReader: () => {
        calls += 1
        if (calls === 1) return Effect.succeed("not valid json {{{")
        return Effect.succeed(validRecipeJson("Recovered Curry"))
      },
    })
    const alice = await api.signUpWithGoogle({ name: "Alice" })

    const imp = await (
      await api.call("/api/imports", {
        as: alice,
        method: "POST",
        ...json({ kind: "text", text: "Curry recipe notes" }),
      })
    ).json<ImportViewJson>()

    await api.drainImportQueue()
    expect(calls).toBe(2)

    const done = await (
      await api.call(`/api/imports/${imp.id}`, { as: alice })
    ).json<ImportViewJson>()
    expect(done.status).toBe("done")
    expect(done.recipeIds).toHaveLength(1)
  })

  it("marks failed after 2 quiet retries, and supports Try again and Type it myself", async () => {
    let calls = 0
    let shouldSucceed = false
    const api = setup({
      aiReader: () => {
        calls += 1
        if (!shouldSucceed) return Effect.fail(new AiReadFailed({ message: "bad output" }))
        return Effect.succeed(validRecipeJson("Retried Stew"))
      },
    })
    const alice = await api.signUpWithGoogle({ name: "Alice" })

    const imp1 = await (
      await api.call("/api/imports", {
        as: alice,
        method: "POST",
        ...json({ kind: "text", text: "Stew notes" }),
      })
    ).json<ImportViewJson>()

    await api.drainImportQueue()
    // 1 initial attempt + 2 quiet retries = 3 calls
    expect(calls).toBe(3)
    const failed1 = await (
      await api.call(`/api/imports/${imp1.id}`, { as: alice })
    ).json<ImportViewJson>()
    expect(failed1.status).toBe("failed")

    // "Type it myself" creates an empty Draft with the Original attached
    const manualRes = await api.call(`/api/imports/${imp1.id}/type-it-myself`, {
      as: alice,
      method: "POST",
    })
    expect(manualRes.status).toBe(200)
    const manualDraft = await manualRes.json<{
      id: string
      title: string
      originalId: string | null
    }>()
    expect(manualDraft.title).toBe("")
    expect(manualDraft.originalId).toBe(imp1.originalId)

    // Second failed import -> Try again succeeds
    const imp2 = await (
      await api.call("/api/imports", {
        as: alice,
        method: "POST",
        ...json({ kind: "text", text: "Stew notes 2" }),
      })
    ).json<ImportViewJson>()
    await api.drainImportQueue()
    expect(
      (await (await api.call(`/api/imports/${imp2.id}`, { as: alice })).json<ImportViewJson>())
        .status,
    ).toBe("failed")

    shouldSucceed = true
    const retryRes = await api.call(`/api/imports/${imp2.id}/retry`, { as: alice, method: "POST" })
    expect(retryRes.status).toBe(200)
    await api.drainImportQueue()
    const retried = await (
      await api.call(`/api/imports/${imp2.id}`, { as: alice })
    ).json<ImportViewJson>()
    expect(retried.status).toBe("done")
  })

  it("marks not_a_recipe when the model reports the input is not a recipe", async () => {
    const api = setup({
      aiReader: () => Effect.succeed(JSON.stringify({ isRecipe: false, recipes: [] })),
    })
    const alice = await api.signUpWithGoogle({ name: "Alice" })

    const imp = await (
      await api.call("/api/imports", {
        as: alice,
        method: "POST",
        ...json({ kind: "text", text: "Grocery store receipt $42.10" }),
      })
    ).json<ImportViewJson>()

    await api.drainImportQueue()
    const status = await (
      await api.call(`/api/imports/${imp.id}`, { as: alice })
    ).json<ImportViewJson>()
    expect(status.status).toBe("not_a_recipe")
    expect(status.recipeIds).toEqual([])
  })

  it("waits for budget on 3036/429 and runs automatically once the Clock crosses 00:00 UTC", async () => {
    let budgetExhausted = true
    const api = setup({
      aiReader: () =>
        budgetExhausted
          ? Effect.fail(new AiBudgetExhausted())
          : Effect.succeed(validRecipeJson("Morning Pancakes")),
    })
    const day1 = Date.UTC(2026, 11, 8, 22, 0, 0) // 22:00 UTC
    await api.clock.setTime(day1)
    const alice = await api.signUpWithGoogle({ name: "Alice" })

    const imp = await (
      await api.call("/api/imports", {
        as: alice,
        method: "POST",
        ...json({ kind: "text", text: "Pancake recipe" }),
      })
    ).json<ImportViewJson>()

    // First run hits 3036/429 -> waiting_for_budget until 00:00 UTC next day
    await api.drainImportQueue()
    const waiting = await (
      await api.call(`/api/imports/${imp.id}`, { as: alice })
    ).json<ImportViewJson>()
    expect(waiting.status).toBe("waiting_for_budget")
    expect(waiting.retryAfter).toBe(Date.UTC(2026, 11, 9, 0, 0, 0))
    expect(api.queued).toHaveLength(1)
    expect(api.queued[0]?.delaySeconds).toBe(2 * 3600)

    // Draining before midnight UTC does NOT fail and re-enqueues
    await api.clock.setTime(Date.UTC(2026, 11, 8, 23, 30, 0))
    await api.drainImportQueue()
    const stillWaiting = await (
      await api.call(`/api/imports/${imp.id}`, { as: alice })
    ).json<ImportViewJson>()
    expect(stillWaiting.status).toBe("waiting_for_budget")

    // Crossing midnight UTC -> budget resets -> runs and succeeds!
    budgetExhausted = false
    await api.clock.setTime(Date.UTC(2026, 11, 9, 0, 1, 0))
    await api.drainImportQueue()
    const done = await (
      await api.call(`/api/imports/${imp.id}`, { as: alice })
    ).json<ImportViewJson>()
    expect(done.status).toBe("done")
    expect(done.recipeIds).toHaveLength(1)
  })

  it("allows cancel only while queued and skips cancelled jobs in the queue consumer", async () => {
    let readerCalled = false
    const api = setup({
      aiReader: () => {
        readerCalled = true
        return Effect.succeed(validRecipeJson("Should Not Run"))
      },
    })
    const alice = await api.signUpWithGoogle({ name: "Alice" })

    const imp = await (
      await api.call("/api/imports", {
        as: alice,
        method: "POST",
        ...json({ kind: "text", text: "Mistaken paste" }),
      })
    ).json<ImportViewJson>()

    // Cancel while queued succeeds
    const cancelRes = await api.call(`/api/imports/${imp.id}/cancel`, {
      as: alice,
      method: "POST",
    })
    expect(cancelRes.status).toBe(200)
    expect((await cancelRes.json<ImportViewJson>()).status).toBe("cancelled")

    // Queue consumer sees cancelled and does not call AiReader
    await api.drainImportQueue()
    expect(readerCalled).toBe(false)

    // Cancelling again is refused (409)
    const cancelAgain = await api.call(`/api/imports/${imp.id}/cancel`, {
      as: alice,
      method: "POST",
    })
    expect(cancelAgain.status).toBe(409)
  })

  it("enforces input bounds and has no per-Member Import limit", async () => {
    const api = setup()
    const alice = await api.signUpWithGoogle({ name: "Alice" })

    // Empty text -> 422
    expect(
      (
        await api.call("/api/imports", {
          as: alice,
          method: "POST",
          ...json({ kind: "text", text: "   " }),
        })
      ).status,
    ).toBe(422)

    // Over 10,000 chars -> 422
    expect(
      (
        await api.call("/api/imports", {
          as: alice,
          method: "POST",
          ...json({ kind: "text", text: "a".repeat(10_001) }),
        })
      ).status,
    ).toBe(422)

    // 0 photos -> 422
    expect(
      (
        await api.call("/api/imports", {
          as: alice,
          method: "POST",
          ...json({ kind: "photos", photoIds: [] }),
        })
      ).status,
    ).toBe(422)

    // No per-Member limit: 10 Imports in a row all succeed
    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        api.call("/api/imports", {
          as: alice,
          method: "POST",
          ...json({ kind: "text", text: `Recipe ${i}` }),
        }),
      ),
    )
    for (const res of responses) {
      expect(res.status).toBe(200)
    }
  })

  it("stores markedSpots (uncertain + guessed), hides them from non-owners, and resolves them via resolveSpot or save", async () => {
    const api = setup({
      aiReader: () =>
        Effect.succeed(
          JSON.stringify({
            isRecipe: true,
            recipes: [
              {
                title: "Nani's Halwa",
                description: null,
                yieldCount: 4,
                yieldNoun: "servings",
                totalTimeMinutes: 30,
                ingredients: [
                  {
                    section: null,
                    name: "semolina",
                    originalName: null,
                    englishName: null,
                    quantity: "1",
                    unit: "cup",
                    note: null,
                    optional: false,
                    linkedRecipeIndex: null,
                  },
                ],
                steps: [{ text: "Roast semolina in ghee.", ingredientIndices: [0] }],
                tips: [],
                suggestedTags: [],
                markedSpots: [
                  {
                    field: "ingredient",
                    index: 0,
                    reason: "uncertain",
                    originalExcerpt: "1 c? suji",
                    originalPage: 1,
                  },
                  {
                    field: "totalTime",
                    index: null,
                    reason: "guessed",
                    originalExcerpt: null,
                    originalPage: null,
                  },
                ],
              },
            ],
          }),
        ),
    })
    const alice = await api.signUpWithGoogle({ name: "Alice" })
    const bob = await api.signUpWithGoogle({ name: "Bob" })

    const created = await (
      await api.call("/api/imports", {
        as: alice,
        method: "POST",
        ...json({ kind: "text", text: "1 c? suji, roast in ghee" }),
      })
    ).json<ImportViewJson>()
    await api.drainImportQueue()

    const impAfter = await (
      await api.call(`/api/imports/${created.id}`, { as: alice })
    ).json<ImportViewJson>()
    const recipeId = impAfter.recipeIds[0]!

    const detail = await (
      await api.call(`/api/recipes/${recipeId}`, { as: alice })
    ).json<{
      recipe: {
        id: string
        version: number
        title: string
        description: string
        yield: { count: number; noun: string } | null
        totalTime: number | null
        ingredientSections: ReadonlyArray<unknown>
        ingredients: ReadonlyArray<{
          id: string
          sectionId: string | null
          quantity: { amount: number; upTo: number | null } | null
          unit: string | null
          name: string
          note: string
          optional: boolean
          linkedRecipeId: string | null
        }>
        steps: ReadonlyArray<unknown>
        tips: ReadonlyArray<unknown>
        tags: ReadonlyArray<string>
        coverPhotoId: string | null
        markedSpots: ReadonlyArray<{
          id: string
          field: string
          partId: string | null
          reason: string
          originalExcerpt: string | null
          originalPage: number | null
        }>
        checkedAgainstOriginalAt: number | null
      }
    }>()

    expect(detail.recipe.markedSpots).toEqual([
      {
        id: "spot-1",
        field: "ingredient",
        partId: detail.recipe.ingredients[0]!.id,
        reason: "uncertain",
        originalExcerpt: "1 c? suji",
        originalPage: 1,
      },
      {
        id: "spot-2",
        field: "totalTime",
        partId: null,
        reason: "guessed",
        originalExcerpt: null,
        originalPage: null,
      },
    ])
    expect(detail.recipe.checkedAgainstOriginalAt).toBeNull()

    // Non-owner cannot resolve spots or confirm original
    expect(
      (
        await api.call(`/api/recipes/${recipeId}/spots/spot-1/resolve`, {
          as: bob,
          method: "POST",
        })
      ).status,
    ).toBe(404)

    // Owner clicks "Looks right" on spot-1
    const resolved1 = await api.call(`/api/recipes/${recipeId}/spots/spot-1/resolve`, {
      as: alice,
      method: "POST",
    })
    expect(resolved1.status).toBe(200)
    const afterSpot1 = await resolved1.json<{
      version: number
      markedSpots: ReadonlyArray<{ id: string }>
    }>()
    expect(afterSpot1.markedSpots.map((s) => s.id)).toEqual(["spot-2"])

    // Owner edits totalTime and resolves spot-2 in one save
    const saved = await api.call(`/api/recipes/${recipeId}`, {
      as: alice,
      method: "PUT",
      ...json({
        baseVersion: afterSpot1.version,
        content: {
          title: detail.recipe.title,
          description: detail.recipe.description,
          yield: detail.recipe.yield,
          totalTime: 45,
          ingredientSections: detail.recipe.ingredientSections,
          ingredients: detail.recipe.ingredients,
          steps: detail.recipe.steps,
          tips: detail.recipe.tips,
          tags: detail.recipe.tags,
          coverPhotoId: detail.recipe.coverPhotoId,
        },
        resolvedSpotIds: ["spot-2"],
      }),
    })
    expect(saved.status).toBe(200)
    const afterSpot2 = await saved.json<{
      version: number
      totalTime: number
      markedSpots: ReadonlyArray<{ id: string }>
    }>()
    expect(afterSpot2.totalTime).toBe(45)
    expect(afterSpot2.markedSpots).toEqual([])
  })

  it("enforces Publish Check 8 on unconfirmed imported Drafts and passes after confirm-original", async () => {
    const api = setup({
      aiReader: () => Effect.succeed(validRecipeJson("Nani's Biryani")),
    })
    const alice = await api.signUpWithGoogle({ name: "Alice" })
    const bob = await api.signUpWithGoogle({ name: "Bob" })

    const created = await (
      await api.call("/api/imports", {
        as: alice,
        method: "POST",
        ...json({ kind: "text", text: "2 cups basmati rice" }),
      })
    ).json<ImportViewJson>()
    await api.drainImportQueue()
    const imp = await (
      await api.call(`/api/imports/${created.id}`, { as: alice })
    ).json<ImportViewJson>()
    const recipeId = imp.recipeIds[0]!

    // Publishing before confirming against the Original fails with Check 8 ("original")
    const failPub = await api.call(`/api/recipes/${recipeId}/publish`, {
      as: alice,
      method: "POST",
      ...json({ baseVersion: 1, visibility: "public" }),
    })
    expect(failPub.status).toBe(422)
    const failBody = await failPub.json<{
      checklist: ReadonlyArray<{ check: string; passed: boolean }>
    }>()
    expect(failBody).toMatchObject({ _tag: "PublishChecksFailed" })
    expect(failBody.checklist.filter((c) => !c.passed).map((c) => c.check)).toEqual(["original"])

    // Confirming against the Original sets checkedAgainstOriginalAt and bumps version
    const confirmRes = await api.call(`/api/recipes/${recipeId}/confirm-original`, {
      as: alice,
      method: "POST",
    })
    expect(confirmRes.status).toBe(200)
    const confirmed = await confirmRes.json<{
      version: number
      checkedAgainstOriginalAt: number | null
    }>()
    expect(confirmed.checkedAgainstOriginalAt).not.toBeNull()

    // Now publishing succeeds
    const okPub = await api.call(`/api/recipes/${recipeId}/publish`, {
      as: alice,
      method: "POST",
      ...json({ baseVersion: confirmed.version, visibility: "public" }),
    })
    expect(okPub.status).toBe(200)

    // Non-owner reading the published Recipe never sees markedSpots, original, or checkedAgainstOriginalAt
    const asBob = await (
      await api.call(`/api/recipes/${recipeId}`, { as: bob })
    ).json<{
      recipe: {
        originalId: string | null
        importId: string | null
        markedSpots: ReadonlyArray<unknown>
        checkedAgainstOriginalAt: number | null
      }
      original: unknown
    }>()
    expect(asBob.original).toBeNull()
    expect(asBob.recipe.originalId).toBeNull()
    expect(asBob.recipe.importId).toBeNull()
    expect(asBob.recipe.markedSpots).toEqual([])
    expect(asBob.recipe.checkedAgainstOriginalAt).toBeNull()
  })

  it("turns a multi-recipe Import into separate Drafts sharing one Original, links parts, and removes the Original when the last Recipe is purged", async () => {
    const api = setup({
      aiReader: () =>
        Effect.succeed(
          JSON.stringify({
            isRecipe: true,
            recipes: [
              {
                title: "Samosa",
                description: "Crispy pastry",
                yieldCount: 12,
                yieldNoun: "samosas",
                totalTimeMinutes: 60,
                ingredients: [
                  {
                    section: null,
                    name: "Tamarind Chutney",
                    originalName: null,
                    englishName: null,
                    quantity: "1/2",
                    unit: "cup",
                    note: "for serving",
                    optional: false,
                    linkedRecipeIndex: 1,
                  },
                ],
                steps: [{ text: "Fill pastry and fry.", ingredientIndices: [0] }],
                tips: [],
                suggestedTags: ["festive"],
                markedSpots: [],
              },
              {
                title: "Tamarind Chutney",
                description: "Sweet and tangy",
                yieldCount: 1,
                yieldNoun: "jar",
                totalTimeMinutes: 20,
                ingredients: [
                  {
                    section: null,
                    name: "tamarind pulp",
                    originalName: null,
                    englishName: null,
                    quantity: "1",
                    unit: "cup",
                    note: null,
                    optional: false,
                    linkedRecipeIndex: null,
                  },
                ],
                steps: [{ text: "Simmer pulp with jaggery.", ingredientIndices: [0] }],
                tips: [],
                suggestedTags: [],
                markedSpots: [],
              },
              {
                title: "Mint Tea",
                description: "Unrelated drink on the same page",
                yieldCount: 2,
                yieldNoun: "servings",
                totalTimeMinutes: 10,
                ingredients: [
                  {
                    section: null,
                    name: "mint leaves",
                    originalName: null,
                    englishName: null,
                    quantity: "1",
                    unit: "handful",
                    note: null,
                    optional: false,
                    linkedRecipeIndex: null,
                  },
                ],
                steps: [{ text: "Steep mint in hot water.", ingredientIndices: [0] }],
                tips: [],
                suggestedTags: [],
                markedSpots: [],
              },
            ],
          }),
        ),
    })
    const alice = await api.signUpWithGoogle({ name: "Alice" })
    const photoId = await uploadOriginalPhoto(api, alice)

    const created = await (
      await api.call("/api/imports", {
        as: alice,
        method: "POST",
        ...json({ kind: "photos", photoIds: [photoId] }),
      })
    ).json<ImportViewJson>()
    await api.drainImportQueue()

    // Multi-recipe Import appears in /api/me/imports with all 3 Draft summaries
    const active = await (
      await api.call("/api/me/imports", { as: alice })
    ).json<
      Array<
        ImportViewJson & {
          recipes: ReadonlyArray<{
            id: string
            title: string
            state: string
            openSpotCount: number
          }>
        }
      >
    >()
    const card = active.find((i) => i.id === created.id)
    expect(card).toBeDefined()
    expect(card!.status).toBe("done")
    expect(card!.recipeIds).toHaveLength(3)
    expect(card!.recipes.map((r) => r.title)).toEqual(["Samosa", "Tamarind Chutney", "Mint Tea"])

    const [samosaId, chutneyId, teaId] = card!.recipeIds
    if (samosaId === undefined || chutneyId === undefined || teaId === undefined) {
      throw new Error("Expected 3 recipeIds")
    }

    // Verify all 3 share one Original and Samosa links to Tamarind Chutney while Mint Tea has no links
    const samosa = await (
      await api.call(`/api/recipes/${samosaId}`, { as: alice })
    ).json<{
      recipe: {
        originalId: string | null
        ingredients: ReadonlyArray<{ linkedRecipeId: string | null }>
      }
      linkedRecipes: ReadonlyArray<{ id: string; title: string | null }>
    }>()
    const chutney = await (
      await api.call(`/api/recipes/${chutneyId}`, { as: alice })
    ).json<{
      recipe: {
        originalId: string | null
        ingredients: ReadonlyArray<{ linkedRecipeId: string | null }>
      }
    }>()
    const tea = await (
      await api.call(`/api/recipes/${teaId}`, { as: alice })
    ).json<{
      recipe: {
        originalId: string | null
        ingredients: ReadonlyArray<{ linkedRecipeId: string | null }>
      }
    }>()

    expect(samosa.recipe.originalId).toBe(created.originalId)
    expect(chutney.recipe.originalId).toBe(created.originalId)
    expect(tea.recipe.originalId).toBe(created.originalId)
    expect(samosa.recipe.ingredients[0]!.linkedRecipeId).toBe(chutneyId)
    expect(samosa.linkedRecipes).toEqual([
      { id: chutneyId, access: "full", title: "Tamarind Chutney" },
    ])
    expect(chutney.recipe.ingredients[0]!.linkedRecipeId).toBeNull()
    expect(tea.recipe.ingredients[0]!.linkedRecipeId).toBeNull()

    // Dismissing the multi-recipe summary card hides it from /api/me/imports without deleting Drafts
    const dismissRes = await api.call(`/api/imports/${created.id}/dismiss`, {
      as: alice,
      method: "POST",
    })
    expect(dismissRes.status).toBe(204)

    // Purging the first two Drafts keeps the Original alive for the third
    await Promise.all(
      [samosaId, chutneyId].map(async (id) => {
        expect((await api.call(`/api/recipes/${id}`, { as: alice, method: "DELETE" })).status).toBe(
          200,
        )
        expect(
          (await api.call(`/api/me/recently-deleted/${id}`, { as: alice, method: "DELETE" }))
            .status,
        ).toBe(204)
      }),
    )
    expect((await api.call(`/api/originals/${created.originalId}`, { as: alice })).status).toBe(200)

    // Purging the last Recipe using the Original removes the Original (and its R2 photo) immediately
    expect((await api.call(`/api/recipes/${teaId}`, { as: alice, method: "DELETE" })).status).toBe(
      200,
    )
    expect(
      (await api.call(`/api/me/recently-deleted/${teaId}`, { as: alice, method: "DELETE" })).status,
    ).toBe(204)
    expect((await api.call(`/api/originals/${created.originalId}`, { as: alice })).status).toBe(404)
  })
})
