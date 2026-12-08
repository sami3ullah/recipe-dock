import { and, asc, count, desc, eq, inArray, isNotNull, isNull, lt, lte, or } from "drizzle-orm"
import { Effect, Layer, Schema } from "effect"

import { Notification, NotificationStore } from "@recipe-dock/domain"

import { Db } from "../db/db.ts"
import { notification } from "../db/schema.ts"

const decodeNotification = Schema.decodeUnknownSync(Notification)
const decodeActorIds = Schema.decodeUnknownSync(Schema.Array(Schema.String))

const parseActors = (raw: string): ReadonlyArray<string> => decodeActorIds(JSON.parse(raw))

const toDomain = (row: typeof notification.$inferSelect): Notification =>
  decodeNotification({
    ...row,
    actorIds: parseActors(row.actorIds),
  })

/** An opaque list position: a bumped time and an id to break ties. */
const encodeCursor = (at: number, id: string) => `${at}.${id}`

const decodeCursor = (cursor: string | null) => {
  const match = cursor === null ? null : /^(\d+)\.(.+)$/.exec(cursor)
  return match === null ? null : { at: Number(match[1]), id: String(match[2]) }
}

const likeEventKey = (recipeId: string) => `recipe_liked:${recipeId}`

export const NotificationStoreD1 = Layer.effect(
  NotificationStore,
  Effect.gen(function* () {
    const db = yield* Db

    return NotificationStore.of({
      insertIfNew: (item) =>
        db
          .insert(notification)
          .values({
            ...item,
            exportId: item.exportId ?? null,
            actorIds: JSON.stringify(item.actorIds),
          })
          .onConflictDoNothing()
          .pipe(Effect.orDie, Effect.asVoid),

      upsertCollapsedLike: ({ id, recipientId, actorId, recipeId, recipeTitle, at }) =>
        Effect.gen(function* () {
          const eventKey = likeEventKey(recipeId)
          const [existing] = yield* db
            .select()
            .from(notification)
            .where(
              and(eq(notification.recipientId, recipientId), eq(notification.eventKey, eventKey)),
            )
            .pipe(Effect.orDie)

          if (existing === undefined) {
            yield* db
              .insert(notification)
              .values({
                id,
                recipientId,
                kind: "recipe_liked",
                eventKey,
                actorIds: JSON.stringify([actorId]),
                recipeId,
                commentId: null,
                groupId: null,
                exportId: null,
                targetTitle: recipeTitle,
                groupName: null,
                readAt: null,
                createdAt: at,
                bumpedAt: at,
              })
              .onConflictDoNothing()
              .pipe(Effect.orDie)
            return
          }

          const actors = [actorId, ...parseActors(existing.actorIds).filter((a) => a !== actorId)]
          yield* db
            .update(notification)
            .set({
              actorIds: JSON.stringify(actors),
              targetTitle: recipeTitle,
              readAt: null,
              bumpedAt: at,
            })
            .where(eq(notification.id, existing.id))
            .pipe(Effect.orDie)
        }),

      syncLikeActors: (recipientId, recipeId, actorIds) => {
        const eventKey = likeEventKey(recipeId)
        if (actorIds.length === 0) {
          return db
            .delete(notification)
            .where(
              and(eq(notification.recipientId, recipientId), eq(notification.eventKey, eventKey)),
            )
            .pipe(Effect.orDie, Effect.asVoid)
        }
        return db
          .update(notification)
          .set({ actorIds: JSON.stringify(actorIds) })
          .where(
            and(eq(notification.recipientId, recipientId), eq(notification.eventKey, eventKey)),
          )
          .pipe(Effect.orDie, Effect.asVoid)
      },

      listFor: (recipientId, { cursor, limit }) => {
        const after = decodeCursor(cursor)
        return db
          .select()
          .from(notification)
          .where(
            and(
              eq(notification.recipientId, recipientId),
              after === null
                ? undefined
                : or(
                    lt(notification.bumpedAt, after.at),
                    and(eq(notification.bumpedAt, after.at), lt(notification.id, after.id)),
                  ),
            ),
          )
          .orderBy(desc(notification.bumpedAt), desc(notification.id))
          .limit(limit + 1)
          .pipe(
            Effect.orDie,
            Effect.map((rows) => {
              const page = rows.slice(0, limit)
              const last = page.at(-1)
              return {
                notifications: page.map(toDomain),
                nextCursor:
                  rows.length > limit && last !== undefined
                    ? encodeCursor(last.bumpedAt, last.id)
                    : null,
              }
            }),
          )
      },

      unreadCount: (recipientId) =>
        db
          .select({ n: count() })
          .from(notification)
          .where(and(eq(notification.recipientId, recipientId), isNull(notification.readAt)))
          .pipe(
            Effect.orDie,
            Effect.map(([row]) => row?.n ?? 0),
          ),

      markAllRead: (recipientId, at) =>
        db
          .update(notification)
          .set({ readAt: at })
          .where(and(eq(notification.recipientId, recipientId), isNull(notification.readAt)))
          .pipe(Effect.orDie, Effect.asVoid),

      markRead: (recipientId, id, at) =>
        db
          .update(notification)
          .set({ readAt: at })
          .where(
            and(
              eq(notification.id, id),
              eq(notification.recipientId, recipientId),
              isNull(notification.readAt),
            ),
          )
          .pipe(Effect.orDie, Effect.asVoid),

      listForRecipe: (recipeId) =>
        db
          .select()
          .from(notification)
          .where(eq(notification.recipeId, recipeId))
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.map(toDomain)),
          ),

      listForMemberWithRecipe: (recipientId) =>
        db
          .select()
          .from(notification)
          .where(and(eq(notification.recipientId, recipientId), isNotNull(notification.recipeId)))
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.map(toDomain)),
          ),

      deleteByIds: (ids) =>
        ids.length === 0
          ? Effect.void
          : db
              .delete(notification)
              .where(inArray(notification.id, ids))
              .pipe(Effect.orDie, Effect.asVoid),

      deleteForComment: (commentId) =>
        db
          .delete(notification)
          .where(eq(notification.commentId, commentId))
          .pipe(Effect.orDie, Effect.asVoid),

      deleteForRecipe: (recipeId, kinds) => {
        if (kinds !== undefined && kinds.length === 0) return Effect.void
        return db
          .delete(notification)
          .where(
            kinds === undefined
              ? eq(notification.recipeId, recipeId)
              : and(eq(notification.recipeId, recipeId), inArray(notification.kind, kinds)),
          )
          .pipe(Effect.orDie, Effect.asVoid)
      },

      deleteForGroup: (groupId, kinds, recipientId) => {
        if (kinds.length === 0) return Effect.void
        return db
          .delete(notification)
          .where(
            and(
              eq(notification.groupId, groupId),
              inArray(notification.kind, kinds),
              recipientId === undefined ? undefined : eq(notification.recipientId, recipientId),
            ),
          )
          .pipe(Effect.orDie, Effect.asVoid)
      },

      deleteExpiredBefore: (beforeMs, limit) =>
        Effect.gen(function* () {
          const rows = yield* db
            .select({ id: notification.id })
            .from(notification)
            .where(lte(notification.bumpedAt, beforeMs))
            .orderBy(asc(notification.bumpedAt), asc(notification.id))
            .limit(limit)
            .pipe(Effect.orDie)

          if (rows.length === 0) return 0
          const ids = rows.map(({ id }) => id)
          yield* db.delete(notification).where(inArray(notification.id, ids)).pipe(Effect.orDie)
          return ids.length
        }),
    })
  }),
)
