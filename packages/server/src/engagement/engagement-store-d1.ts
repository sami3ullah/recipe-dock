import { and, asc, count, desc, eq, gt, gte, isNull, lt, lte, or, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import {
  Comment,
  EngagementStore,
  MemberId,
  RecipeId,
  totalTimeRangeBounds,
} from "@recipe-dock/domain"

import { Db } from "../db/db.ts"
import { comment, recipe, recipeFavorite, recipeLike } from "../db/schema.ts"

const decodeComment = Schema.decodeUnknownSync(Comment)

/** An opaque list position: a time and an id to break ties. */
const encodeCursor = (at: number, id: string) => `${at}.${id}`

const decodeCursor = (cursor: string | null) => {
  const match = cursor === null ? null : /^(\d+)\.(.+)$/.exec(cursor)
  return match === null ? null : { at: Number(match[1]), id: String(match[2]) }
}

export const EngagementStoreD1 = Layer.effect(
  EngagementStore,
  Effect.gen(function* () {
    const db = yield* Db

    return EngagementStore.of({
      // One round trip: every count is a subquery on the Recipe row.
      engagement: (member, recipeId) =>
        db
          .select({
            likeCount:
              sql<number>`(select count(*) from ${recipeLike} where ${recipeLike.recipeId} = ${recipeId})`.mapWith(
                Number,
              ),
            liked:
              sql<number>`exists (select 1 from ${recipeLike} where ${recipeLike.recipeId} = ${recipeId} and ${recipeLike.memberId} = ${member})`.mapWith(
                Number,
              ),
            favorited:
              sql<number>`exists (select 1 from ${recipeFavorite} where ${recipeFavorite.recipeId} = ${recipeId} and ${recipeFavorite.memberId} = ${member})`.mapWith(
                Number,
              ),
            commentCount:
              sql<number>`(select count(*) from ${comment} where ${comment.recipeId} = ${recipeId} and ${comment.deletedAt} is null and ${comment.moderatorHiddenAt} is null and not exists (select 1 from member_profile mp where mp.member_id = ${comment.authorId} and (mp.suspended_at is not null or mp.deletion_scheduled_at is not null)))`.mapWith(
                Number,
              ),
          })
          .from(recipe)
          .where(eq(recipe.id, recipeId))
          .pipe(
            Effect.orDie,
            Effect.map(([row]) => ({
              likeCount: row?.likeCount ?? 0,
              liked: row?.liked === 1,
              favorited: row?.favorited === 1,
              commentCount: row?.commentCount ?? 0,
            })),
          ),

      counts: (recipeId) =>
        db
          .select({
            likeCount:
              sql<number>`(select count(*) from ${recipeLike} where ${recipeLike.recipeId} = ${recipeId})`.mapWith(
                Number,
              ),
            commentCount:
              sql<number>`(select count(*) from ${comment} where ${comment.recipeId} = ${recipeId} and ${comment.deletedAt} is null and ${comment.moderatorHiddenAt} is null and not exists (select 1 from member_profile mp where mp.member_id = ${comment.authorId} and (mp.suspended_at is not null or mp.deletion_scheduled_at is not null)))`.mapWith(
                Number,
              ),
          })
          .from(recipe)
          .where(eq(recipe.id, recipeId))
          .pipe(
            Effect.orDie,
            Effect.map(([row]) => ({
              likeCount: row?.likeCount ?? 0,
              commentCount: row?.commentCount ?? 0,
            })),
          ),

      insertComment: (row) => db.insert(comment).values(row).pipe(Effect.orDie, Effect.asVoid),

      findComment: (id) =>
        db
          .select()
          .from(comment)
          .where(eq(comment.id, id))
          .pipe(
            Effect.orDie,
            Effect.map(([row]) =>
              row === undefined ? Option.none() : Option.some(decodeComment(row)),
            ),
          ),

      updateComment: (row) =>
        db
          .update(comment)
          .set({
            authorId: row.authorId,
            text: row.text,
            editedAt: row.editedAt,
            deletedAt: row.deletedAt,
            moderatorHiddenAt: row.moderatorHiddenAt,
            moderatorHideReason: row.moderatorHideReason,
          })
          .where(eq(comment.id, row.id))
          .pipe(Effect.orDie, Effect.asVoid),

      commentsOn: (recipeId) =>
        db
          .select()
          .from(comment)
          .where(eq(comment.recipeId, recipeId))
          // rowid keeps Comments posted in the same millisecond in posting order.
          .orderBy(asc(comment.createdAt), sql`rowid`)
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.map((row) => decodeComment(row))),
          ),

      commentsPostedSince: (author, since) =>
        db
          .select({ n: count() })
          .from(comment)
          .where(and(eq(comment.authorId, author), gt(comment.createdAt, since)))
          .pipe(
            Effect.orDie,
            Effect.map(([row]) => row?.n ?? 0),
          ),

      commentsByAuthor: (author) =>
        db
          .select()
          .from(comment)
          .where(eq(comment.authorId, author))
          .orderBy(asc(comment.createdAt), sql`rowid`)
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.map((row) => decodeComment(row))),
          ),

      hasReplies: (commentId) =>
        db
          .select({ n: count() })
          .from(comment)
          .where(and(eq(comment.parentId, commentId), isNull(comment.deletedAt)))
          .pipe(
            Effect.orDie,
            Effect.map(([row]) => (row?.n ?? 0) > 0),
          ),

      deleteCommentHard: (commentId) =>
        db.delete(comment).where(eq(comment.id, commentId)).pipe(Effect.orDie, Effect.asVoid),

      likesByMember: (member) =>
        db
          .select({ recipeId: recipeLike.recipeId, likedAt: recipeLike.likedAt })
          .from(recipeLike)
          .where(eq(recipeLike.memberId, member))
          .orderBy(desc(recipeLike.likedAt))
          .pipe(
            Effect.orDie,
            Effect.map((rows) =>
              rows.map((r) => ({ recipeId: RecipeId.make(r.recipeId), likedAt: r.likedAt })),
            ),
          ),

      favoritesByMember: (member) =>
        db
          .select({ recipeId: recipeFavorite.recipeId, favoritedAt: recipeFavorite.favoritedAt })
          .from(recipeFavorite)
          .where(eq(recipeFavorite.memberId, member))
          .orderBy(desc(recipeFavorite.favoritedAt))
          .pipe(
            Effect.orDie,
            Effect.map((rows) =>
              rows.map((r) => ({
                recipeId: RecipeId.make(r.recipeId),
                favoritedAt: r.favoritedAt,
              })),
            ),
          ),

      like: (member, recipeId, at) =>
        db
          .insert(recipeLike)
          .values({ recipeId, memberId: member, likedAt: at })
          .onConflictDoNothing()
          .returning({ memberId: recipeLike.memberId })
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.length > 0),
          ),

      unlike: (member, recipeId) =>
        db
          .delete(recipeLike)
          .where(and(eq(recipeLike.recipeId, recipeId), eq(recipeLike.memberId, member)))
          .pipe(Effect.orDie, Effect.asVoid),

      likers: (recipeId) =>
        db
          .select({ memberId: recipeLike.memberId })
          .from(recipeLike)
          .where(eq(recipeLike.recipeId, recipeId))
          .orderBy(desc(recipeLike.likedAt), desc(recipeLike.memberId))
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.map(({ memberId }) => MemberId.make(memberId))),
          ),

      favorite: (member, recipeId, at) =>
        db
          .insert(recipeFavorite)
          .values({ memberId: member, recipeId, favoritedAt: at })
          .onConflictDoNothing()
          .pipe(Effect.orDie, Effect.asVoid),

      unfavorite: (member, recipeId) =>
        db
          .delete(recipeFavorite)
          .where(and(eq(recipeFavorite.memberId, member), eq(recipeFavorite.recipeId, recipeId)))
          .pipe(Effect.orDie, Effect.asVoid),

      favoritesOf: (member, { cursor, limit, totalTime }) => {
        const after = decodeCursor(cursor)
        const bounds =
          totalTime === null || totalTime === undefined ? null : totalTimeRangeBounds(totalTime)
        const timeFilter =
          bounds === null
            ? undefined
            : bounds.minMinutes !== null && bounds.maxMinutes !== null
              ? and(
                  gte(recipe.totalTimeMinutes, bounds.minMinutes),
                  lte(recipe.totalTimeMinutes, bounds.maxMinutes),
                )
              : bounds.maxMinutes !== null
                ? lte(recipe.totalTimeMinutes, bounds.maxMinutes)
                : bounds.minMinutes !== null
                  ? gte(recipe.totalTimeMinutes, bounds.minMinutes)
                  : undefined
        return db
          .select({ recipeId: recipeFavorite.recipeId, favoritedAt: recipeFavorite.favoritedAt })
          .from(recipeFavorite)
          .innerJoin(recipe, eq(recipe.id, recipeFavorite.recipeId))
          .where(
            and(
              eq(recipeFavorite.memberId, member),
              timeFilter,
              after === null
                ? undefined
                : or(
                    lt(recipeFavorite.favoritedAt, after.at),
                    and(
                      eq(recipeFavorite.favoritedAt, after.at),
                      lt(recipeFavorite.recipeId, after.id),
                    ),
                  ),
            ),
          )
          .orderBy(desc(recipeFavorite.favoritedAt), desc(recipeFavorite.recipeId))
          .limit(limit + 1)
          .pipe(
            Effect.orDie,
            Effect.map((rows) => {
              const page = rows.slice(0, limit)
              const last = page.at(-1)
              return {
                recipeIds: page.map(({ recipeId }) => RecipeId.make(recipeId)),
                nextCursor:
                  rows.length > limit && last !== undefined
                    ? encodeCursor(last.favoritedAt, last.recipeId)
                    : null,
              }
            }),
          )
      },
    })
  }),
)
