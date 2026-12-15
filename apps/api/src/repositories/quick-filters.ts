import {
  DEFAULT_QUICK_FILTERS,
  FACET_GROUPS,
  chipId,
  makeChip,
  type FacetGroup,
  type QuickFilterChip,
  type QuickFilterInput,
  type QuickFiltersResponse,
} from "@dish-book/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Database } from "../db/db.js";
import { userQuickFiltersTable, usersTable } from "../db/schema.js";
import { getAccessibleTagSet } from "./recipes.js";

function isFacetGroup(value: string): value is FacetGroup {
  return (FACET_GROUPS as readonly string[]).includes(value);
}

export async function getUserQuickFilters(
  database: Database,
  userId: string,
): Promise<QuickFiltersResponse> {
  const [user] = await database
    .select({ customized: usersTable.quickFiltersCustomized })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);

  if (!user?.customized) {
    return {
      items: [...DEFAULT_QUICK_FILTERS],
      customized: false,
    };
  }

  const rows = await database
    .select({
      id: userQuickFiltersTable.id,
      facetGroup: userQuickFiltersTable.facetGroup,
      value: userQuickFiltersTable.value,
      position: userQuickFiltersTable.position,
    })
    .from(userQuickFiltersTable)
    .where(eq(userQuickFiltersTable.userId, userId))
    .orderBy(asc(userQuickFiltersTable.position));

  const hasPinnedTags = rows.some((r) => r.facetGroup === "tag");
  const accessibleTags = hasPinnedTags ? await getAccessibleTagSet(database, userId) : null;

  const orphanIds: string[] = [];
  const items: QuickFilterChip[] = [];

  for (const row of rows) {
    if (!isFacetGroup(row.facetGroup)) continue;
    if (row.facetGroup === "tag" && accessibleTags && !accessibleTags.has(row.value)) {
      orphanIds.push(row.id);
      continue;
    }
    items.push(makeChip(row.facetGroup, row.value));
  }

  if (orphanIds.length > 0) {
    await database
      .delete(userQuickFiltersTable)
      .where(
        and(eq(userQuickFiltersTable.userId, userId), inArray(userQuickFiltersTable.id, orphanIds)),
      );
  }

  return {
    items,
    customized: true,
  };
}

export async function saveUserQuickFilters(
  database: Database,
  userId: string,
  inputs: QuickFilterInput[],
): Promise<QuickFiltersResponse> {
  // Deduplicate while preserving order
  const seen = new Set<string>();
  const unique: QuickFilterInput[] = [];
  for (const item of inputs) {
    const key = chipId(item.group, item.value);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  }

  await database.transaction(async (tx) => {
    await tx.delete(userQuickFiltersTable).where(eq(userQuickFiltersTable.userId, userId));

    if (unique.length > 0) {
      await tx.insert(userQuickFiltersTable).values(
        unique.map((item, index) => ({
          userId,
          facetGroup: item.group,
          value: item.value,
          position: index,
        })),
      );
    }

    await tx
      .update(usersTable)
      .set({ quickFiltersCustomized: true })
      .where(eq(usersTable.id, userId));
  });

  return getUserQuickFilters(database, userId);
}

export async function resetUserQuickFilters(
  database: Database,
  userId: string,
): Promise<QuickFiltersResponse> {
  await database.transaction(async (tx) => {
    await tx.delete(userQuickFiltersTable).where(eq(userQuickFiltersTable.userId, userId));
    await tx
      .update(usersTable)
      .set({ quickFiltersCustomized: false })
      .where(eq(usersTable.id, userId));
  });

  return {
    items: [...DEFAULT_QUICK_FILTERS],
    customized: false,
  };
}
