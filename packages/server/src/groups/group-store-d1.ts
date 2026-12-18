import { and, asc, count, desc, eq, isNull, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import type { GroupId, MemberId } from "@recipe-dock/domain"
import { Group, GroupStore, GroupSummary, Membership } from "@recipe-dock/domain"

import { Db } from "../db/db.ts"
import { groupMember, groupRecipe, groups, recipe } from "../db/schema.ts"
import { ownerNotSuspended } from "../recipes/recipe-filter-scopes.ts"

const decodeGroup = Schema.decodeUnknownSync(Group)
const decodeSummary = Schema.decodeUnknownSync(GroupSummary)
const decodeMembership = Schema.decodeUnknownSync(Membership)

/**
 * Adds a membership only if it is new and both limits still hold, in one
 * statement, so concurrent joins can't slip past a limit.
 */
const addMemberSql = `insert into group_member (group_id, member_id, joined_at)
  select ?, ?, ?
  where not exists (select 1 from group_member where group_id = ? and member_id = ?)
    and (select count(*) from group_member where group_id = ?) < ?
    and (select count(*) from group_member where member_id = ?) < ?
  returning member_id`

const buildGroupCounts = (db: Effect.Success<typeof Db>) => ({
  memberCount: db
    .select({ value: count() })
    .from(groupMember)
    .where(eq(groupMember.groupId, groups.id)),
  recipeCount: db
    .select({ value: count() })
    .from(groupRecipe)
    .innerJoin(recipe, eq(recipe.id, groupRecipe.recipeId))
    .where(
      and(
        eq(groupRecipe.groupId, groups.id),
        isNull(recipe.deletedAt),
        eq(recipe.state, "published"),
        isNull(recipe.moderatorHiddenAt),
        ownerNotSuspended,
      ),
    ),
})

export const GroupStoreD1 = Layer.effect(
  GroupStore,
  Effect.gen(function* () {
    const db = yield* Db
    const client = db.$client

    const findWhere = (condition: ReturnType<typeof eq>) =>
      db
        .select()
        .from(groups)
        .where(condition)
        .pipe(
          Effect.orDie,
          Effect.map(([row]) =>
            row === undefined ? Option.none() : Option.some(decodeGroup(row)),
          ),
        )

    const { memberCount, recipeCount } = buildGroupCounts(db)

    return GroupStore.of({
      insert: (group, admin) =>
        Effect.gen(function* () {
          const insertGroup = db.insert(groups).values(group).toSQL()
          const insertAdmin = db
            .insert(groupMember)
            .values({ groupId: group.id, memberId: admin.memberId, joinedAt: admin.joinedAt })
            .toSQL()
          yield* client.batch([
            client.unsafe(insertGroup.sql, insertGroup.params),
            client.unsafe(insertAdmin.sql, insertAdmin.params),
          ])
        }).pipe(Effect.orDie),

      find: (id) => findWhere(eq(groups.id, id)),

      findByInvite: (inviteToken) => findWhere(eq(groups.inviteToken, inviteToken)),

      update: (group) =>
        db
          .update(groups)
          .set({
            name: group.name,
            description: group.description,
            adminId: group.adminId,
            inviteToken: group.inviteToken,
          })
          .where(eq(groups.id, group.id))
          .pipe(Effect.orDie, Effect.asVoid),

      delete: (id) => db.delete(groups).where(eq(groups.id, id)).pipe(Effect.orDie, Effect.asVoid),

      members: (id) =>
        db
          .select({ memberId: groupMember.memberId, joinedAt: groupMember.joinedAt })
          .from(groupMember)
          .where(eq(groupMember.groupId, id))
          // Same-millisecond joins keep the order they were stored in.
          .orderBy(asc(groupMember.joinedAt), sql`rowid`)
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.map((row) => decodeMembership(row))),
          ),

      addMember: (id: GroupId, { memberId, joinedAt }, limits) =>
        Effect.gen(function* () {
          const added = yield* client.unsafe(addMemberSql, [
            id,
            memberId,
            joinedAt,
            id,
            memberId,
            id,
            limits.members,
            memberId,
            limits.groupsPerMember,
          ])
          if (added.length > 0) return "added" as const
          const [already] = yield* db
            .select({ memberId: groupMember.memberId })
            .from(groupMember)
            .where(and(eq(groupMember.groupId, id), eq(groupMember.memberId, memberId)))
          if (already !== undefined) return "alreadyMember" as const
          const [members] = yield* db
            .select({ value: count() })
            .from(groupMember)
            .where(eq(groupMember.groupId, id))
          return (members?.value ?? 0) >= limits.members
            ? ("members" as const)
            : ("groupsPerMember" as const)
        }).pipe(Effect.orDie),

      removeMember: (id, memberId) =>
        db
          .delete(groupMember)
          .where(and(eq(groupMember.groupId, id), eq(groupMember.memberId, memberId)))
          .pipe(Effect.orDie, Effect.asVoid),

      groupsOf: (memberId: MemberId) =>
        db
          .select({
            id: groups.id,
            name: groups.name,
            description: groups.description,
            adminId: groups.adminId,
            memberCount: sql<number>`(${memberCount})`,
            recipeCount: sql<number>`(${recipeCount})`,
          })
          .from(groupMember)
          .innerJoin(groups, eq(groups.id, groupMember.groupId))
          .where(eq(groupMember.memberId, memberId))
          .orderBy(desc(groupMember.joinedAt), desc(groups.id))
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.map((row) => decodeSummary(row))),
          ),

      adminCount: (memberId) =>
        db
          .select({ value: count() })
          .from(groups)
          .where(eq(groups.adminId, memberId))
          .pipe(
            Effect.orDie,
            Effect.map(([row]) => row?.value ?? 0),
          ),
    })
  }),
)
