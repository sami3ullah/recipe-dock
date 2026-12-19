import type { SQL } from "drizzle-orm"
import { and, desc, eq, exists, isNull, or, sql } from "drizzle-orm"

import type { MemberId, RecipeFilterScope } from "@recipe-dock/domain"

import { groupMember, groupRecipe, recipe as table, recipeFavorite } from "../db/schema.ts"
import type { DrizzleDb } from "./recipe-filter-conditions.ts"

/** True when the Recipe's owner is neither suspended nor pending Account Deletion. */
export const ownerNotSuspended: SQL = sql`NOT EXISTS (
  SELECT 1 FROM member_profile mp_susp
  WHERE mp_susp.member_id = ${table.ownerId}
    AND (mp_susp.suspended_at IS NOT NULL OR mp_susp.deletion_scheduled_at IS NOT NULL)
)`

const sharedToMemberGroup = (db: DrizzleDb, memberId: MemberId): SQL =>
  exists(
    db
      .select({ one: sql`1` })
      .from(groupRecipe)
      .innerJoin(groupMember, eq(groupMember.groupId, groupRecipe.groupId))
      .where(and(eq(groupRecipe.recipeId, table.id), eq(groupMember.memberId, memberId))),
  )

const publishedVisibleToMember = (db: DrizzleDb, memberId: MemberId): SQL =>
  and(
    isNull(table.deletedAt),
    eq(table.state, "published"),
    isNull(table.moderatorHiddenAt),
    ownerNotSuspended,
    or(
      eq(table.ownerId, memberId),
      eq(table.visibility, "public"),
      sharedToMemberGroup(db, memberId),
    ),
  )!

/**
 * Accessible scope: every non-Deleted Recipe the Member owns (Drafts included)
 * plus every Published, non-Deleted, non-Moderator-hidden Recipe from an active
 * owner shared to at least one Group the Member belongs to.
 */
export const buildAccessibleCondition = (db: DrizzleDb, memberId: MemberId): SQL =>
  and(
    isNull(table.deletedAt),
    or(
      eq(table.ownerId, memberId),
      and(
        eq(table.state, "published"),
        isNull(table.moderatorHiddenAt),
        ownerNotSuspended,
        sharedToMemberGroup(db, memberId),
      ),
    ),
  )!

const assertNever = (value: never): never => {
  throw new Error(`Unhandled scope: ${String(value)}`)
}

export const buildScopeCondition = (
  db: DrizzleDb,
  memberId: MemberId,
  scope: RecipeFilterScope,
): SQL => {
  switch (scope.kind) {
    case "accessible":
      return buildAccessibleCondition(db, memberId)
    case "favorites":
      return and(
        publishedVisibleToMember(db, memberId),
        exists(
          db
            .select({ one: sql`1` })
            .from(recipeFavorite)
            .where(
              and(eq(recipeFavorite.recipeId, table.id), eq(recipeFavorite.memberId, memberId)),
            ),
        ),
      )!
    case "public":
      return and(
        isNull(table.deletedAt),
        eq(table.state, "published"),
        eq(table.visibility, "public"),
        isNull(table.moderatorHiddenAt),
        ownerNotSuspended,
      )!
    case "group":
      return and(
        isNull(table.deletedAt),
        eq(table.state, "published"),
        isNull(table.moderatorHiddenAt),
        ownerNotSuspended,
        exists(
          db
            .select({ one: sql`1` })
            .from(groupRecipe)
            .where(and(eq(groupRecipe.recipeId, table.id), eq(groupRecipe.groupId, scope.groupId))),
        ),
      )!
    case "member":
      return and(eq(table.ownerId, scope.memberId), publishedVisibleToMember(db, memberId))!
  }
  return assertNever(scope)
}

/**
 * Every Recipe visible to `memberId` across all filterable scopes: own
 * non-Deleted Recipes (Drafts included) plus Published, non-Deleted,
 * non-Moderator-hidden Recipes from active owners that are Public or shared
 * to a Group `memberId` belongs to.
 */
export const buildVisibleToMemberCondition = (db: DrizzleDb, memberId: MemberId): SQL =>
  or(buildAccessibleCondition(db, memberId), buildScopeCondition(db, memberId, { kind: "public" }))!

export const buildScopeOrderBy = (memberId: MemberId, scope: RecipeFilterScope): SQL[] => {
  switch (scope.kind) {
    case "public":
      return [desc(table.firstPublicAt), desc(table.id)]
    case "favorites":
      return [
        desc(
          sql`(SELECT rf.favorited_at FROM recipe_favorite rf WHERE rf.recipe_id = ${table.id} AND rf.member_id = ${memberId})`,
        ),
        desc(table.id),
      ]
    case "group":
      return [
        desc(
          sql`(SELECT gr.shared_at FROM group_recipe gr WHERE gr.recipe_id = ${table.id} AND gr.group_id = ${scope.groupId})`,
        ),
        desc(table.id),
      ]
    case "accessible":
    case "member":
      return [desc(table.updatedAt), desc(table.id)]
  }
  return assertNever(scope)
}
