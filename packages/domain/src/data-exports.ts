/**
 * Data Export use cases: requesting an export (at most once per 24 hours),
 * building the ZIP in the background queue consumer (JSON of profile, Recipes
 * incl. Drafts & Recently deleted with purge date, Comments, Likes, Favorites,
 * Group memberships + Originals & Cover Photos), notifying the Member with a
 * 7-day download link, streaming the ZIP, and erasing expired exports daily.
 *
 * Suspended Members (#44) can still request, list, and download their Data Export.
 */
import { Effect, Option } from "effect"

import {
  type DataExport,
  DataExportId,
  type DataExportView,
  ExportNotAvailable,
  ExportRateLimited,
} from "./data-export.ts"
import { exportExpiresAt, exportNextAllowedAt } from "./data-export-limits.ts"
import { originalPhotoKey } from "./imports.ts"
import type { MemberId } from "./member.ts"
import { notify } from "./notifications.ts"
import { coverPhotoKey } from "./photos.ts"
import {
  DataExportQueue,
  DataExportStore,
  EngagementStore,
  GroupStore,
  ImportStore,
  MemberStore,
  now,
  PhotoStore,
  RecipeStore,
} from "./ports.ts"
import { purgeAtOf } from "./recently-deleted.ts"
import { buildZip, type ZipEntry } from "./zip.ts"

export const dataExportKey = (ownerId: MemberId, exportId: DataExportId) =>
  `exports/${ownerId}/${exportId}.zip`

export const dataExportDownloadUrl = (exportId: DataExportId) =>
  `/api/me/data-exports/${encodeURIComponent(exportId)}/download`

const toView = (record: DataExport, currentTime: number): DataExportView => {
  const isExpired =
    record.status === "expired" ||
    (record.status === "ready" && record.expiresAt !== null && currentTime >= record.expiresAt)
  const status = isExpired ? "expired" : record.status
  return {
    id: record.id,
    status,
    sizeBytes: record.sizeBytes,
    requestedAt: record.requestedAt,
    completedAt: record.completedAt,
    expiresAt: record.expiresAt,
    downloadUrl: status === "ready" ? dataExportDownloadUrl(record.id) : null,
  }
}

const streamToBytes = (stream: ReadableStream<Uint8Array>): Effect.Effect<Uint8Array> =>
  Effect.promise(async () => new Uint8Array(await new Response(stream).arrayBuffer()))

/** Requests a new Data Export. At most once per 24 hours per Member. */
export const requestDataExport = Effect.fn("requestDataExport")(function* (memberId: MemberId) {
  const store = yield* DataExportStore
  const time = yield* now
  const latest = yield* store.latestFor(memberId)
  if (Option.isSome(latest)) {
    const nextAllowed = exportNextAllowedAt(latest.value.requestedAt)
    if (time < nextAllowed) {
      return yield* new ExportRateLimited({ nextAllowedAt: nextAllowed })
    }
  }

  const record: DataExport = {
    id: DataExportId.make(crypto.randomUUID()),
    ownerId: memberId,
    status: "queued",
    r2Key: null,
    sizeBytes: null,
    requestedAt: time,
    completedAt: null,
    expiresAt: null,
  }
  yield* store.insert(record)
  yield* (yield* DataExportQueue).enqueue(record.id)
  return toView(record, time)
})

/** Lists the Member's Data Exports, newest first. */
export const listDataExports = Effect.fn("listDataExports")(function* (memberId: MemberId) {
  const store = yield* DataExportStore
  const [records, time] = yield* Effect.all([store.listFor(memberId), now])
  return records.map((record) => toView(record, time))
})

/** Streams the Member's ready, non-expired Data Export ZIP. */
export const downloadDataExport = Effect.fn("downloadDataExport")(function* (
  memberId: MemberId,
  exportId: DataExportId,
) {
  const store = yield* DataExportStore
  const found = yield* store.find(exportId)
  if (Option.isNone(found)) return yield* new ExportNotAvailable()
  const record = found.value
  const time = yield* now
  if (
    record.ownerId !== memberId ||
    record.status !== "ready" ||
    record.r2Key === null ||
    record.expiresAt === null ||
    time >= record.expiresAt
  ) {
    return yield* new ExportNotAvailable()
  }
  const file = yield* (yield* PhotoStore).read(record.r2Key)
  if (Option.isNone(file)) return yield* new ExportNotAvailable()
  return file.value
})

/**
 * Queue consumer: gathers all data belonging to the Member, packs it into a
 * ZIP stored in R2, marks the export ready (expiring in 7 days), and sends a
 * Notification with the download link.
 */
export const processDataExport = Effect.fn("processDataExport")(function* (exportId: DataExportId) {
  const store = yield* DataExportStore
  const found = yield* store.find(exportId)
  if (Option.isNone(found)) return
  const record = found.value
  if (record.status === "ready" || record.status === "expired") return

  yield* store.update({ ...record, status: "running" })

  const ownerId = record.ownerId
  const members = yield* MemberStore
  const recipesStore = yield* RecipeStore
  const engagement = yield* EngagementStore
  const groupsStore = yield* GroupStore
  const importsStore = yield* ImportStore
  const photos = yield* PhotoStore

  const profileOpt = yield* members.profile(ownerId).pipe(
    Effect.map(Option.some),
    Effect.catchTag("MemberNotFound", () => Effect.succeed(Option.none())),
  )

  if (Option.isNone(profileOpt)) {
    yield* store.update({ ...record, status: "failed" })
    return
  }

  const [recipes, comments, likes, favorites, groups, originals] = yield* Effect.all([
    recipesStore.listAllOwnedBy(ownerId),
    engagement.commentsByAuthor(ownerId),
    engagement.likesByMember(ownerId),
    engagement.favoritesByMember(ownerId),
    groupsStore.groupsOf(ownerId),
    importsStore.listOriginalsByOwner(ownerId),
  ])

  const exportedRecipes = recipes.map((recipe) => ({
    ...recipe,
    exportState: recipe.deletedAt !== null ? ("recently_deleted" as const) : recipe.state,
    purgeAt: recipe.deletedAt === null ? null : purgeAtOf(recipe.deletedAt),
  }))

  const entries: Array<ZipEntry> = [
    { name: "profile.json", data: JSON.stringify(profileOpt.value, null, 2) },
    { name: "recipes.json", data: JSON.stringify(exportedRecipes, null, 2) },
    { name: "comments.json", data: JSON.stringify(comments, null, 2) },
    { name: "likes.json", data: JSON.stringify(likes, null, 2) },
    { name: "favorites.json", data: JSON.stringify(favorites, null, 2) },
    { name: "groups.json", data: JSON.stringify(groups, null, 2) },
    { name: "originals.json", data: JSON.stringify(originals, null, 2) },
  ]

  // Include Cover Photos for all Recipes (including Drafts and Recently deleted).
  for (const recipe of recipes) {
    if (recipe.coverPhotoId === null) continue
    const largeKey = coverPhotoKey(ownerId, recipe.coverPhotoId, "large")
    let file = yield* photos.read(largeKey)
    if (Option.isNone(file)) {
      file = yield* photos.read(coverPhotoKey(ownerId, recipe.coverPhotoId, "small"))
    }
    if (Option.isSome(file)) {
      const bytes = yield* streamToBytes(file.value.body)
      entries.push({
        name: `cover-photos/${recipe.id}/${recipe.coverPhotoId}.jpg`,
        data: bytes,
      })
    }
  }

  // Include Originals (text and R2 photos).
  for (const orig of originals) {
    if (orig.kind === "text" && orig.text !== null) {
      entries.push({
        name: `originals/${orig.id}/text.txt`,
        data: orig.text,
      })
    }
    for (const photoId of orig.photoIds) {
      const file = yield* photos.read(originalPhotoKey(ownerId, photoId))
      if (Option.isSome(file)) {
        const bytes = yield* streamToBytes(file.value.body)
        entries.push({
          name: `originals/${orig.id}/${photoId}.jpg`,
          data: bytes,
        })
      }
    }
  }

  const zip = buildZip(entries)
  const key = dataExportKey(ownerId, record.id)
  yield* photos.put(key, zip, "application/zip")

  const completedAt = yield* now
  const expiresAt = exportExpiresAt(completedAt)
  yield* store.update({
    ...record,
    status: "ready",
    r2Key: key,
    sizeBytes: zip.byteLength,
    completedAt,
    expiresAt,
  })

  yield* notify({
    recipientId: ownerId,
    actorId: null,
    kind: "data_export_ready",
    eventKey: `data_export_ready:${record.id}`,
    exportId: record.id,
  })
})

/** Daily cleanup: deletes expired Data Export ZIPs from R2 and marks them expired. */
export const purgeExpiredExports = (
  limit: number,
): Effect.Effect<number, never, DataExportStore | PhotoStore> =>
  Effect.gen(function* () {
    const store = yield* DataExportStore
    const photos = yield* PhotoStore
    const time = yield* now
    const expired = yield* store.listExpiredBefore(time, limit)
    if (expired.length === 0) return 0

    const keys = expired.flatMap((record) => (record.r2Key === null ? [] : [record.r2Key]))
    if (keys.length > 0) {
      yield* photos.remove(keys)
    }
    yield* Effect.forEach(
      expired,
      (record) => store.update({ ...record, status: "expired", r2Key: null }),
      { concurrency: 10, discard: true },
    )
    return expired.length
  }).pipe(Effect.withSpan("purgeExpiredExports"))
