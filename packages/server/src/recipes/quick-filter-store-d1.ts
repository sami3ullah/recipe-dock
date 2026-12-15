import { and, asc, eq, inArray } from "drizzle-orm"
import { Effect, Layer } from "effect"

import {
  chipId,
  DEFAULT_QUICK_FILTERS,
  isFacetGroup,
  makeChip,
  QuickFilterStore,
  type MemberId,
  type QuickFilterChip,
  type QuickFilterInput,
  type QuickFiltersResponse,
} from "@recipe-dock/domain"

import { Db } from "../db/db.ts"
import { memberProfile, memberQuickFilter } from "../db/schema.ts"
import { getAccessibleTagSet } from "./recipe-filter-query.ts"

export const QuickFilterStoreD1 = Layer.effect(
  QuickFilterStore,
  Effect.gen(function* () {
    const db = yield* Db
    const client = db.$client

    const readForMember = (memberId: MemberId): Effect.Effect<QuickFiltersResponse> =>
      Effect.gen(function* () {
        const [profile] = yield* db
          .select({ customized: memberProfile.quickFiltersCustomized })
          .from(memberProfile)
          .where(eq(memberProfile.memberId, memberId))
          .limit(1)
          .pipe(Effect.orDie)

        if (!profile || profile.customized === 0) {
          return {
            items: [...DEFAULT_QUICK_FILTERS],
            customized: false,
          }
        }

        const rows = yield* db
          .select({
            id: memberQuickFilter.id,
            facetGroup: memberQuickFilter.facetGroup,
            value: memberQuickFilter.value,
            position: memberQuickFilter.position,
          })
          .from(memberQuickFilter)
          .where(eq(memberQuickFilter.memberId, memberId))
          .orderBy(asc(memberQuickFilter.position))
          .pipe(Effect.orDie)

        const hasPinnedTags = rows.some((r) => r.facetGroup === "tag")
        const accessibleTags = hasPinnedTags ? yield* getAccessibleTagSet(db, memberId) : null

        const orphanIds: string[] = []
        const items: QuickFilterChip[] = []

        for (const row of rows) {
          if (!isFacetGroup(row.facetGroup)) continue
          if (row.facetGroup === "tag" && accessibleTags && !accessibleTags.has(row.value)) {
            orphanIds.push(row.id)
            continue
          }
          items.push(makeChip(row.facetGroup, row.value))
        }

        if (orphanIds.length > 0) {
          yield* db
            .delete(memberQuickFilter)
            .where(
              and(
                eq(memberQuickFilter.memberId, memberId),
                inArray(memberQuickFilter.id, orphanIds),
              ),
            )
            .pipe(Effect.orDie)
        }

        return { items, customized: true }
      })

    return QuickFilterStore.of({
      get: readForMember,

      save: (memberId, inputs) =>
        Effect.gen(function* () {
          const seen = new Set<string>()
          const unique: QuickFilterInput[] = []
          for (const item of inputs) {
            const key = chipId(item.group, item.value)
            if (!seen.has(key)) {
              seen.add(key)
              unique.push(item)
            }
          }

          const statements = [
            client.unsafe("delete from member_quick_filter where member_id = ?", [memberId]),
            ...unique.map((item, index) =>
              client.unsafe(
                "insert into member_quick_filter (id, member_id, facet_group, value, position) values (?, ?, ?, ?, ?)",
                [crypto.randomUUID(), memberId, item.group, item.value, index],
              ),
            ),
            client.unsafe(
              `insert into member_profile (member_id, quick_filters_customized)
               values (?, 1)
               on conflict(member_id) do update set quick_filters_customized = 1`,
              [memberId],
            ),
          ]

          yield* client.batch(statements).pipe(Effect.orDie)
          return yield* readForMember(memberId)
        }),

      reset: (memberId) =>
        Effect.gen(function* () {
          yield* client
            .batch([
              client.unsafe("delete from member_quick_filter where member_id = ?", [memberId]),
              client.unsafe(
                `insert into member_profile (member_id, quick_filters_customized)
                 values (?, 0)
                 on conflict(member_id) do update set quick_filters_customized = 0`,
                [memberId],
              ),
            ])
            .pipe(Effect.orDie)
          return {
            items: [...DEFAULT_QUICK_FILTERS],
            customized: false,
          }
        }),
    })
  }),
)
