import { and, eq, inArray, isNotNull, lte, or } from "drizzle-orm"
import { Effect, Layer, Schema } from "effect"

import { Country, MemberId, MemberNotFound, MemberProfile, MemberStore } from "@recipe-dock/domain"

import { Db } from "../db/db.ts"
import { memberProfile, session, user } from "../db/schema.ts"

const decodeCountry = Schema.decodeUnknownSync(Schema.NullOr(Country))

const parseModeratorEmails = (raw?: string): ReadonlySet<string> =>
  new Set(
    (raw ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.length > 0),
  )

export const MemberStoreD1 = (moderatorEmailsRaw?: string) => {
  const configModerators = parseModeratorEmails(moderatorEmailsRaw)

  return Layer.effect(
    MemberStore,
    Effect.gen(function* () {
      const db = yield* Db

      const profile = (id: MemberId) =>
        db
          .select({
            googleName: user.name,
            image: user.image,
            displayName: memberProfile.displayName,
            country: memberProfile.country,
          })
          .from(user)
          .leftJoin(memberProfile, eq(memberProfile.memberId, user.id))
          .where(eq(user.id, id))
          .pipe(
            Effect.orDie,
            Effect.flatMap(([row]) =>
              row === undefined
                ? Effect.fail(new MemberNotFound({ id }))
                : Effect.succeed(
                    new MemberProfile({
                      id,
                      // The Member's own name wins; Google's name shows until they set one.
                      displayName: row.displayName ?? row.googleName,
                      avatarUrl: row.image,
                      country: decodeCountry(row.country),
                    }),
                  ),
            ),
          )

      return MemberStore.of({
        profile,
        profiles: (ids) =>
          ids.length === 0
            ? Effect.succeed([])
            : Effect.forEach(
                // D1 binds at most 100 parameters per statement.
                Array.from({ length: Math.ceil(ids.length / 90) }, (_, i) =>
                  ids.slice(i * 90, i * 90 + 90),
                ),
                (chunk) =>
                  db
                    .select({
                      id: user.id,
                      googleName: user.name,
                      image: user.image,
                      displayName: memberProfile.displayName,
                      country: memberProfile.country,
                    })
                    .from(user)
                    .leftJoin(memberProfile, eq(memberProfile.memberId, user.id))
                    .where(inArray(user.id, chunk))
                    .pipe(Effect.orDie),
              ).pipe(
                Effect.map((chunks) =>
                  chunks.flat().map(
                    (row) =>
                      new MemberProfile({
                        id: MemberId.make(row.id),
                        displayName: row.displayName ?? row.googleName,
                        avatarUrl: row.image,
                        country: decodeCountry(row.country),
                      }),
                  ),
                ),
              ),
        updateProfile: (id, changes) =>
          Effect.gen(function* () {
            // Fails with MemberNotFound before writing for a Member who is gone.
            yield* profile(id)
            const set = {
              ...(changes.displayName === undefined ? {} : { displayName: changes.displayName }),
              ...(changes.country === undefined ? {} : { country: changes.country }),
            }
            if (Object.keys(set).length > 0) {
              yield* db
                .insert(memberProfile)
                .values({ memberId: id, ...set })
                .onConflictDoUpdate({ target: memberProfile.memberId, set })
                .pipe(Effect.orDie)
            }
            if (changes.displayName !== undefined) {
              yield* db.$client
                .batch([
                  db.$client.unsafe(
                    `delete from recipe_fts where recipe_id in (select id from recipe where owner_id = ?)`,
                    [id],
                  ),
                  db.$client.unsafe(
                    `insert into recipe_fts (recipe_id, title, ingredients, tags, author_name)
                       select
                         r.id,
                         r.title,
                         coalesce((select group_concat(json_extract(value, '$.name'), ' ') from json_each(r.ingredients)), ''),
                         coalesce((select group_concat(value, ' ') from json_each(r.tags)), ''),
                         coalesce(mp.display_name, u.name, '')
                       from recipe r
                       join user u on u.id = r.owner_id
                       left join member_profile mp on mp.member_id = r.owner_id
                       where r.owner_id = ? and r.state = 'published' and r.deleted_at is null`,
                    [id],
                  ),
                ])
                .pipe(Effect.orDie)
            }
            return yield* profile(id)
          }),
        accountState: (id) =>
          db
            .select({
              email: user.email,
              isModerator: memberProfile.isModerator,
              suspendedAt: memberProfile.suspendedAt,
              suspensionReason: memberProfile.suspensionReason,
              deletionScheduledAt: memberProfile.deletionScheduledAt,
            })
            .from(user)
            .leftJoin(memberProfile, eq(memberProfile.memberId, user.id))
            .where(eq(user.id, id))
            .pipe(
              Effect.orDie,
              Effect.flatMap(([row]) =>
                row === undefined
                  ? Effect.fail(new MemberNotFound({ id }))
                  : Effect.succeed({
                      isModerator:
                        row.isModerator === 1 || configModerators.has(row.email.toLowerCase()),
                      suspendedAt: row.suspendedAt ?? null,
                      suspensionReason: row.suspensionReason ?? null,
                      deletionScheduledAt: row.deletionScheduledAt ?? null,
                    }),
              ),
            ),
        suspendedIds: (ids) =>
          ids.length === 0
            ? Effect.succeed([])
            : Effect.forEach(
                Array.from({ length: Math.ceil(ids.length / 90) }, (_, i) =>
                  ids.slice(i * 90, i * 90 + 90),
                ),
                (chunk) =>
                  db
                    .select({ memberId: memberProfile.memberId })
                    .from(memberProfile)
                    .where(
                      and(
                        inArray(memberProfile.memberId, chunk),
                        isNotNull(memberProfile.suspendedAt),
                      ),
                    )
                    .pipe(Effect.orDie),
              ).pipe(
                Effect.map((chunks) =>
                  chunks.flat().map(({ memberId }) => MemberId.make(memberId)),
                ),
              ),
        hiddenMemberIds: (ids) =>
          ids.length === 0
            ? Effect.succeed([])
            : Effect.forEach(
                Array.from({ length: Math.ceil(ids.length / 90) }, (_, i) =>
                  ids.slice(i * 90, i * 90 + 90),
                ),
                (chunk) =>
                  db
                    .select({ memberId: memberProfile.memberId })
                    .from(memberProfile)
                    .where(
                      and(
                        inArray(memberProfile.memberId, chunk),
                        or(
                          isNotNull(memberProfile.suspendedAt),
                          isNotNull(memberProfile.deletionScheduledAt),
                        ),
                      ),
                    )
                    .pipe(Effect.orDie),
              ).pipe(
                Effect.map((chunks) =>
                  chunks.flat().map(({ memberId }) => MemberId.make(memberId)),
                ),
              ),
        suspend: (id, reason, at) =>
          Effect.gen(function* () {
            yield* profile(id)
            yield* db
              .insert(memberProfile)
              .values({ memberId: id, suspendedAt: at, suspensionReason: reason })
              .onConflictDoUpdate({
                target: memberProfile.memberId,
                set: { suspendedAt: at, suspensionReason: reason },
              })
              .pipe(Effect.orDie)
          }),
        scheduleDeletion: (id, at) =>
          Effect.gen(function* () {
            yield* profile(id)
            yield* db
              .insert(memberProfile)
              .values({ memberId: id, deletionScheduledAt: at })
              .onConflictDoUpdate({
                target: memberProfile.memberId,
                set: { deletionScheduledAt: at },
              })
              .pipe(Effect.orDie)
          }),
        cancelDeletion: (id) =>
          Effect.gen(function* () {
            yield* profile(id)
            yield* db
              .insert(memberProfile)
              .values({ memberId: id, deletionScheduledAt: null })
              .onConflictDoUpdate({
                target: memberProfile.memberId,
                set: { deletionScheduledAt: null },
              })
              .pipe(Effect.orDie)
          }),
        revokeSessions: (id) =>
          db.delete(session).where(eq(session.userId, id)).pipe(Effect.orDie, Effect.asVoid),
        listAccountsDueForErasure: (dueBeforeMs, limit) =>
          db
            .select({ memberId: memberProfile.memberId })
            .from(memberProfile)
            .where(
              or(
                lte(memberProfile.deletionScheduledAt, dueBeforeMs),
                lte(memberProfile.suspendedAt, dueBeforeMs),
              ),
            )
            .limit(limit)
            .pipe(
              Effect.orDie,
              Effect.map((rows) => rows.map(({ memberId }) => MemberId.make(memberId))),
            ),
        eraseMember: (id) =>
          db.delete(user).where(eq(user.id, id)).pipe(Effect.orDie, Effect.asVoid),
      })
    }),
  )
}
