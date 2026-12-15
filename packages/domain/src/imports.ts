/**
 * Import and Original use cases.
 *
 * - Upload Original photos (1-5 JPEG copies at 2560 px long edge, 82% quality)
 * - Create an Import (photos or pasted text up to 10,000 chars) — no per-Member limit
 * - Queue consumer (`processImport`): calls AiReader, validates against Draft schema
 *   with up to 2 quiet retries, handles 3036/429 budget exhaustion by waiting until
 *   after 00:00 UTC, creates Draft(s) + Import-done Notification
 * - Cancel (only while queued), Retry, "Type it myself", Dismiss
 * - Original owner-only viewing, photo streaming, deletion, and "Import again"
 */
import { Effect, Option } from "effect"
import * as Schema from "effect/Schema"

import {
  type CreateImportRequest,
  ImportCannotCancel,
  ImportCannotRetry,
  ImportId,
  ImportInvalidInput,
  ImportNotAvailable,
  type ImportRecipeSummary,
  type ImportView,
  type Original,
  OriginalId,
  OriginalNotAvailable,
  type OriginalPhotoUpload,
  type OriginalPhotoUploadRequest,
  type RecipeImport,
} from "./import.ts"
import { importLimits, importPhotoType } from "./import-limits.ts"
import { AiOutput, mapAiOutputToDrafts, nextUtcMidnightMs } from "./import-mapping.ts"
import type { MemberId } from "./member.ts"
import { notify } from "./notifications.ts"
import { PhotoNotUploaded, PhotoRefused } from "./photos.ts"
import { AiReader, ImportQueue, ImportStore, now, PhotoStore, RecipeStore } from "./ports.ts"
import { PhotoId, type Recipe, type RecipeContent, RecipeId, type Tag } from "./recipe.ts"

/** Maximum delay Cloudflare Queues accepts per message (12 hours). */
const MAX_QUEUE_DELAY_SECONDS = 43_200

export const originalPhotoKey = (owner: MemberId, photoId: PhotoId) =>
  `originals/${owner}/${photoId}.jpg`

const fitsOriginalPhoto = (size: number) =>
  Number.isInteger(size) && size > 0 && size <= importLimits.photoMaxBytes

/** Presigned upload URL for one Import photo (2560 px JPEG 82%). */
export const requestOriginalPhotoUpload = Effect.fn("requestOriginalPhotoUpload")(function* (
  member: MemberId,
  request: OriginalPhotoUploadRequest,
) {
  if (request.contentType !== importPhotoType) {
    return yield* new PhotoRefused({ reason: "type" })
  }
  if (!fitsOriginalPhoto(request.size)) {
    return yield* new PhotoRefused({ reason: "size" })
  }
  const photos = yield* PhotoStore
  const photoId = PhotoId.make(crypto.randomUUID())
  const upload = yield* photos.uploadTarget(originalPhotoKey(member, photoId), {
    contentType: importPhotoType,
    size: request.size,
  })
  return { photoId, upload } satisfies OriginalPhotoUpload
})

const requireOriginalPhotoUploaded = Effect.fn("requireOriginalPhotoUploaded")(function* (
  owner: MemberId,
  photoId: PhotoId,
) {
  const photos = yield* PhotoStore
  const stored = yield* photos.stat(originalPhotoKey(owner, photoId))
  if (
    Option.isNone(stored) ||
    stored.value.contentType !== importPhotoType ||
    !fitsOriginalPhoto(stored.value.size)
  ) {
    return yield* new PhotoNotUploaded()
  }
  return undefined
})

/** Confirms one Import photo finished uploading to R2. */
export const confirmOriginalPhoto = Effect.fn("confirmOriginalPhoto")(function* (
  member: MemberId,
  photoId: PhotoId,
) {
  yield* requireOriginalPhotoUploaded(member, photoId)
  return { photoId }
})

const toImportView = (
  imp: RecipeImport,
  original: Original | null,
  recipes: ReadonlyArray<ImportRecipeSummary> = [],
): ImportView => ({
  id: imp.id,
  originalId: imp.originalId,
  originalKind: original?.kind ?? "text",
  photoCount: original?.photoIds.length ?? 0,
  status: imp.status,
  retryAfter: imp.retryAfter,
  recipeIds: imp.recipeIds,
  recipes,
  suggestedTags: imp.suggestedTags,
  createdAt: imp.createdAt,
  updatedAt: imp.updatedAt,
})

const loadImportRecipeSummaries = Effect.fn(function* (
  member: MemberId,
  recipeIds: ReadonlyArray<RecipeId>,
): Effect.fn.Return<ReadonlyArray<ImportRecipeSummary>, never, RecipeStore> {
  if (recipeIds.length === 0) return []
  const store = yield* RecipeStore
  const found = yield* store.findMany(recipeIds)
  const byId = new Map(found.map((r) => [r.id, r]))
  const summaries: Array<ImportRecipeSummary> = []
  for (const id of recipeIds) {
    const r = byId.get(id)
    if (r === undefined || r.ownerId !== member || r.deletedAt !== null) continue
    summaries.push({
      id: r.id,
      title: r.title,
      state: r.state,
      openSpotCount: r.markedSpots.length,
    })
  }
  return summaries
})

const findOwnImport = Effect.fn(function* (member: MemberId, id: ImportId) {
  const store = yield* ImportStore
  const found = yield* store.findImport(id)
  if (Option.isNone(found) || found.value.ownerId !== member) {
    return yield* new ImportNotAvailable()
  }
  return found.value
})

const findOwnOriginal = Effect.fn(function* (member: MemberId, id: OriginalId) {
  const store = yield* ImportStore
  const found = yield* store.findOriginal(id)
  if (Option.isNone(found) || found.value.ownerId !== member) {
    return yield* new OriginalNotAvailable()
  }
  return found.value
})

/**
 * Starts a new Import from pasted text (up to 10,000 chars) or 1-5 uploaded
 * photos. Stores the Original, creates a queued Import, and enqueues it.
 * There is no per-Member Import limit.
 */
export const createImport = Effect.fn("createImport")(function* (
  member: MemberId,
  request: CreateImportRequest,
) {
  const time = yield* now
  let original: Original
  if (request.kind === "text") {
    const trimmed = request.text.trim()
    if (trimmed.length === 0) {
      return yield* new ImportInvalidInput({ reason: "empty_text" })
    }
    if (trimmed.length > importLimits.maxTextChars) {
      return yield* new ImportInvalidInput({ reason: "text_too_long" })
    }
    original = {
      id: OriginalId.make(crypto.randomUUID()),
      ownerId: member,
      kind: "text",
      text: request.text,
      photoIds: [],
      createdAt: time,
    }
  } else {
    if (
      request.photoIds.length < importLimits.minPhotos ||
      request.photoIds.length > importLimits.maxPhotos
    ) {
      return yield* new ImportInvalidInput({ reason: "photo_count" })
    }
    yield* Effect.forEach(request.photoIds, (photoId) =>
      requireOriginalPhotoUploaded(member, photoId),
    )
    original = {
      id: OriginalId.make(crypto.randomUUID()),
      ownerId: member,
      kind: "photos",
      text: null,
      photoIds: [...request.photoIds],
      createdAt: time,
    }
  }

  const store = yield* ImportStore
  const queue = yield* ImportQueue
  const recipeImport: RecipeImport = {
    id: ImportId.make(crypto.randomUUID()),
    ownerId: member,
    originalId: original.id,
    status: "queued",
    retryCount: 0,
    retryAfter: null,
    recipeIds: [],
    suggestedTags: [],
    createdAt: time,
    updatedAt: time,
  }
  yield* store.insertOriginal(original)
  yield* store.insertImport(recipeImport)
  yield* queue.enqueue(recipeImport.id)
  return toImportView(recipeImport, original)
})

/**
 * Active Imports for My Recipes (queued, running, waiting for budget, failed,
 * not a recipe), plus completed multi-recipe Imports ("Found N recipes") while
 * at least one of their Drafts/Recipes still exists.
 */
export const myImports = Effect.fn("myImports")(function* (member: MemberId) {
  const store = yield* ImportStore
  const list = yield* store.listActiveFor(member)
  const views = yield* Effect.forEach(list, (imp) =>
    Effect.gen(function* () {
      const orig = yield* store.findOriginal(imp.originalId)
      const recipes =
        imp.status === "done" ? yield* loadImportRecipeSummaries(member, imp.recipeIds) : []
      return toImportView(imp, Option.getOrNull(orig), recipes)
    }),
  )
  return views.filter((view) => view.status !== "done" || view.recipes.length > 0)
})

/** Status of one Import belonging to `member`. */
export const getImport = Effect.fn("getImport")(function* (member: MemberId, id: ImportId) {
  const imp = yield* findOwnImport(member, id)
  const store = yield* ImportStore
  const orig = yield* store.findOriginal(imp.originalId)
  const recipes =
    imp.status === "done" ? yield* loadImportRecipeSummaries(member, imp.recipeIds) : []
  return toImportView(imp, Option.getOrNull(orig), recipes)
})

/** Cancels an Import, ONLY while it is still `queued`. */
export const cancelImport = Effect.fn("cancelImport")(function* (member: MemberId, id: ImportId) {
  const imp = yield* findOwnImport(member, id)
  if (imp.status !== "queued") return yield* new ImportCannotCancel()
  const store = yield* ImportStore
  const time = yield* now
  const cancelled = yield* store.cancelIfQueued(id, time)
  if (!cancelled) return yield* new ImportCannotCancel()
  const orig = yield* store.findOriginal(imp.originalId)
  return toImportView({ ...imp, status: "cancelled", updatedAt: time }, Option.getOrNull(orig))
})

/** Retries a `failed` or `not_a_recipe` Import. */
export const retryImport = Effect.fn("retryImport")(function* (member: MemberId, id: ImportId) {
  const imp = yield* findOwnImport(member, id)
  if (imp.status !== "failed" && imp.status !== "not_a_recipe") {
    return yield* new ImportCannotRetry()
  }
  const store = yield* ImportStore
  const queue = yield* ImportQueue
  const time = yield* now
  const next: RecipeImport = {
    ...imp,
    status: "queued",
    retryCount: 0,
    retryAfter: null,
    updatedAt: time,
  }
  yield* store.updateImport(next)
  yield* queue.enqueue(next.id)
  const orig = yield* store.findOriginal(imp.originalId)
  return toImportView(next, Option.getOrNull(orig))
})

/** Dismisses a `failed`, `not_a_recipe`, or multi-recipe `done` Import card from My Recipes. */
export const dismissImport = Effect.fn("dismissImport")(function* (member: MemberId, id: ImportId) {
  const imp = yield* findOwnImport(member, id)
  if (imp.status !== "failed" && imp.status !== "not_a_recipe" && imp.status !== "done") {
    return yield* new ImportCannotRetry()
  }
  const store = yield* ImportStore
  const time = yield* now
  return yield* store.updateImport({ ...imp, status: "dismissed", updatedAt: time })
})

const emptyDraftContent: RecipeContent = {
  title: "",
  description: "",
  yield: null,
  totalTime: null,
  prepMinutes: null,
  cookMinutes: null,
  ingredientSections: [],
  ingredients: [],
  steps: [],
  tips: [],
  mealTypes: [],
  cuisines: [],
  foodCategories: [],
  tags: [],
  coverPhotoId: null,
}

/**
 * "Type it myself": turns a failed (or not-a-recipe) Import into an empty Draft
 * with the Original attached, so the Member is never stuck.
 */
export const typeItMyself = Effect.fn("typeItMyself")(function* (member: MemberId, id: ImportId) {
  const imp = yield* findOwnImport(member, id)
  if (imp.status !== "failed" && imp.status !== "not_a_recipe") {
    return yield* new ImportCannotRetry()
  }
  const recipes = yield* RecipeStore
  const store = yield* ImportStore
  const time = yield* now
  const draft: Recipe = {
    ...emptyDraftContent,
    id: RecipeId.make(crypto.randomUUID()),
    ownerId: member,
    state: "draft",
    visibility: null,
    groupIds: [],
    version: 1,
    createdAt: time,
    updatedAt: time,
    firstPublishedAt: null,
    firstPublicAt: null,
    lastPublishedAt: null,
    deletedAt: null,
    moderatorHiddenAt: null,
    moderatorHideReason: null,
    originalId: imp.originalId,
    importId: imp.id,
    markedSpots: [],
    // Owner is typing this Draft themselves; no AI reading to confirm.
    checkedAgainstOriginalAt: time,
  }
  yield* recipes.insert(draft)
  yield* store.updateImport({
    ...imp,
    status: "done",
    recipeIds: [draft.id],
    updatedAt: time,
  })
  return draft
})

/** Reads an Original, owner-only. */
export const viewOriginal = Effect.fn("viewOriginal")(function* (member: MemberId, id: OriginalId) {
  return yield* findOwnOriginal(member, id)
})

/** Streams one photo of an Original, owner-only. */
export const originalPhotoFile = Effect.fn("originalPhotoFile")(function* (
  member: MemberId,
  originalId: OriginalId,
  photoId: PhotoId,
) {
  const original = yield* findOwnOriginal(member, originalId)
  if (!original.photoIds.includes(photoId)) return yield* new OriginalNotAvailable()
  const photos = yield* PhotoStore
  const file = yield* photos.read(originalPhotoKey(member, photoId))
  if (Option.isNone(file)) return yield* new OriginalNotAvailable()
  return file.value
})

/** Deletes an Original (owner-only), removing its R2 photos and detaching from Recipes. */
export const deleteOriginal = Effect.fn("deleteOriginal")(function* (
  member: MemberId,
  originalId: OriginalId,
) {
  const original = yield* findOwnOriginal(member, originalId)
  const store = yield* ImportStore
  const photos = yield* PhotoStore
  if (original.photoIds.length > 0) {
    yield* photos.remove(original.photoIds.map((pid) => originalPhotoKey(member, pid)))
  }
  yield* store.clearOriginalFromRecipes(originalId)
  yield* store.deleteOriginal(originalId)
})

/** "Import again": starts a fresh Import from an existing Original (owner-only). */
export const importAgain = Effect.fn("importAgain")(function* (
  member: MemberId,
  originalId: OriginalId,
) {
  const original = yield* findOwnOriginal(member, originalId)
  const store = yield* ImportStore
  const queue = yield* ImportQueue
  const time = yield* now
  const fresh: RecipeImport = {
    id: ImportId.make(crypto.randomUUID()),
    ownerId: member,
    originalId: original.id,
    status: "queued",
    retryCount: 0,
    retryAfter: null,
    recipeIds: [],
    suggestedTags: [],
    createdAt: time,
    updatedAt: time,
  }
  yield* store.insertImport(fresh)
  yield* queue.enqueue(fresh.id)
  return toImportView(fresh, original)
})

const readStreamBytes = (stream: ReadableStream<Uint8Array>): Effect.Effect<Uint8Array> =>
  Effect.promise(async () => new Uint8Array(await new Response(stream).arrayBuffer()))

const parseAiJson = (raw: string): Option.Option<AiOutput> => {
  try {
    const trimmed = raw.trim()
    // Strip markdown code fences if the model wrapped its JSON.
    const unwrapped = trimmed.startsWith("```")
      ? trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
      : trimmed
    const parsed: unknown = JSON.parse(unwrapped)
    const decoded = Schema.decodeUnknownOption(AiOutput)(parsed)
    return decoded
  } catch {
    return Option.none()
  }
}

const delayUntilSeconds = (targetMs: number, nowMs: number): number =>
  Math.min(MAX_QUEUE_DELAY_SECONDS, Math.max(1, Math.ceil((targetMs - nowMs) / 1000)))

/**
 * Queue consumer use case: processes one Import.
 *
 * - Skips cancelled / already-terminal Imports.
 * - If `waiting_for_budget` and Clock has not yet crossed `retryAfter`, re-enqueues.
 * - Calls `AiReader` with up to 2 quiet retries on invalid JSON / schema mismatch / read failure.
 * - On `AiBudgetExhausted` (3036 / 429), sets `waiting_for_budget` with `retryAfter = next 00:00 UTC`
 *   and re-enqueues; nothing fails or is lost.
 * - On success, creates the Draft with Original attached, marks `done`, and sends an `import_done` Notification.
 */
export const processImport = Effect.fn("processImport")(function* (importId: ImportId) {
  const store = yield* ImportStore
  const queue = yield* ImportQueue
  const reader = yield* AiReader
  const photos = yield* PhotoStore
  const recipes = yield* RecipeStore

  const found = yield* store.findImport(importId)
  if (Option.isNone(found)) return
  let imp = found.value

  if (
    imp.status === "cancelled" ||
    imp.status === "dismissed" ||
    imp.status === "done" ||
    imp.status === "failed" ||
    imp.status === "not_a_recipe"
  ) {
    return
  }

  const startMs = yield* now
  if (imp.status === "waiting_for_budget" && imp.retryAfter !== null && startMs < imp.retryAfter) {
    yield* queue.enqueue(imp.id, delayUntilSeconds(imp.retryAfter, startMs))
    return
  }

  const foundOriginal = yield* store.findOriginal(imp.originalId)
  if (Option.isNone(foundOriginal)) {
    yield* store.updateImport({ ...imp, status: "failed", updatedAt: startMs })
    return
  }
  const original = foundOriginal.value

  imp = { ...imp, status: "running", retryAfter: null, updatedAt: startMs }
  yield* store.updateImport(imp)

  // Prepare input for AiReader.
  let input:
    | { readonly kind: "text"; readonly text: string }
    | {
        readonly kind: "photos"
        readonly photos: ReadonlyArray<{ readonly contentType: string; readonly bytes: Uint8Array }>
      }
  if (original.kind === "text") {
    input = { kind: "text", text: original.text ?? "" }
  } else {
    const loadedPhotos: Array<{ readonly contentType: string; readonly bytes: Uint8Array }> = []
    for (const pid of original.photoIds) {
      const file = yield* photos.read(originalPhotoKey(original.ownerId, pid))
      if (Option.isNone(file)) {
        yield* store.updateImport({ ...imp, status: "failed", updatedAt: yield* now })
        return
      }
      const bytes = yield* readStreamBytes(file.value.body)
      loadedPhotos.push({ contentType: file.value.contentType, bytes })
    }
    input = { kind: "photos", photos: loadedPhotos }
  }

  const maxAttempts = 1 + importLimits.maxQuietRetries
  let decodedOutput: AiOutput | null = null
  let retries = imp.retryCount

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const outcome = yield* reader.read(input).pipe(
      Effect.map((raw) => ({ tag: "ok" as const, raw })),
      Effect.catchTag("AiBudgetExhausted", () => Effect.succeed({ tag: "budget" as const })),
      Effect.catchTag("AiReadFailed", () => Effect.succeed({ tag: "failed" as const })),
    )

    if (outcome.tag === "budget") {
      const t = yield* now
      const retryAfter = nextUtcMidnightMs(t)
      yield* store.updateImport({
        ...imp,
        status: "waiting_for_budget",
        retryAfter,
        retryCount: retries,
        updatedAt: t,
      })
      yield* queue.enqueue(imp.id, delayUntilSeconds(retryAfter, t))
      return
    }

    if (outcome.tag === "ok") {
      const parsed = parseAiJson(outcome.raw)
      if (Option.isSome(parsed)) {
        decodedOutput = parsed.value
        break
      }
    }

    if (attempt < maxAttempts) {
      retries += 1
    }
  }

  const endMs = yield* now
  if (decodedOutput === null) {
    yield* store.updateImport({
      ...imp,
      status: "failed",
      retryCount: retries,
      updatedAt: endMs,
    })
    return
  }

  const draftIds = decodedOutput.recipes.map(() => RecipeId.make(crypto.randomUUID()))
  const mapped = mapAiOutputToDrafts(decodedOutput, draftIds)
  if (mapped.kind === "not_a_recipe") {
    yield* store.updateImport({
      ...imp,
      status: "not_a_recipe",
      retryCount: retries,
      updatedAt: endMs,
    })
    return
  }

  const createdDrafts: Array<Recipe> = []
  const mergedTagSet = new Set<Tag>()
  for (const [index, entry] of mapped.drafts.entries()) {
    const draftId = draftIds[index] ?? RecipeId.make(crypto.randomUUID())
    for (const tag of entry.suggestedTags) mergedTagSet.add(tag)
    const draft: Recipe = {
      ...entry.content,
      id: draftId,
      ownerId: imp.ownerId,
      state: "draft",
      visibility: null,
      groupIds: [],
      version: 1,
      createdAt: endMs,
      updatedAt: endMs,
      firstPublishedAt: null,
      firstPublicAt: null,
      lastPublishedAt: null,
      deletedAt: null,
      moderatorHiddenAt: null,
      moderatorHideReason: null,
      originalId: imp.originalId,
      importId: imp.id,
      markedSpots: [...entry.markedSpots],
      checkedAgainstOriginalAt: null,
    }
    yield* recipes.insert(draft)
    createdDrafts.push(draft)
  }

  const createdIds = createdDrafts.map((d) => d.id)
  const firstDraft = createdDrafts[0]!
  yield* store.updateImport({
    ...imp,
    status: "done",
    retryCount: retries,
    recipeIds: createdIds,
    suggestedTags: [...mergedTagSet],
    updatedAt: endMs,
  })
  const targetTitle =
    createdDrafts.length > 1
      ? `Found ${createdDrafts.length} recipes`
      : firstDraft.title === ""
        ? null
        : firstDraft.title
  yield* notify({
    recipientId: imp.ownerId,
    actorId: null,
    kind: "import_done",
    eventKey: `import_done:${imp.id}`,
    recipeId: firstDraft.id,
    targetTitle,
  })
})

/** Removes an Original (and its R2 photos) if no Recipe or active Import still references it. */
export const removeOriginalIfUnused = Effect.fn("removeOriginalIfUnused")(function* (
  originalId: OriginalId,
) {
  const store = yield* ImportStore
  if (yield* store.isOriginalReferenced(originalId)) return false
  const found = yield* store.findOriginal(originalId)
  if (Option.isNone(found)) return false
  const orig = found.value
  if (orig.photoIds.length > 0) {
    const photos = yield* PhotoStore
    yield* photos.remove(orig.photoIds.map((pid) => originalPhotoKey(orig.ownerId, pid)))
  }
  yield* store.deleteOriginal(orig.id)
  return true
})

/** Daily cleanup: re-enqueues any `waiting_for_budget` Imports past `retryAfter`. */
export const resumeDueBudgetImports = Effect.fn("resumeDueBudgetImports")(function* (
  limit: number,
) {
  const store = yield* ImportStore
  const queue = yield* ImportQueue
  const ids = yield* store.listDueBudgetImports(yield* now, limit)
  yield* Effect.forEach(ids, (id) => queue.enqueue(id))
  return ids.length
})

/** Daily cleanup: deletes Originals no longer referenced by any Recipe or active Import. */
export const purgeOrphanedOriginals = Effect.fn("purgeOrphanedOriginals")(function* (
  limit: number,
) {
  const store = yield* ImportStore
  const photos = yield* PhotoStore
  const orphans = yield* store.findOrphanedOriginals(limit)
  for (const orig of orphans) {
    if (orig.photoIds.length > 0) {
      yield* photos.remove(orig.photoIds.map((pid) => originalPhotoKey(orig.ownerId, pid)))
    }
    yield* store.deleteOriginal(orig.id)
  }
  return orphans.length
})
