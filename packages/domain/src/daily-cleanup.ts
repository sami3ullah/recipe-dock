/**
 * The daily scheduled job: everything Recipe Dock promises to erase on time.
 * The Worker's `scheduled` handler runs `dailyCleanup` once a day.
 *
 * Add a task: write it as a use case that erases at most a bounded batch
 * and returns how many it erased, then add it to `tasks` below. Each task
 * runs on its own, so one failing never stops the others; what's left waits
 * for the next run.
 *
 * Budget per run (Workers Free): 50 D1 queries and 1,000 calls to Cloudflare
 * services such as R2. Purging a batch of 200 Recipes takes about 4 D1
 * queries and up to 400 R2 calls. Keep all batches here inside those limits
 * together.
 */
import { Effect } from "effect"

import { purgeExpiredAccounts } from "./account.ts"
import { purgeExpiredExports } from "./data-exports.ts"
import { purgeOrphanedOriginals, resumeDueBudgetImports } from "./imports.ts"
import { purgeExpiredNotifications } from "./notifications.ts"
import type {
  DataExportStore,
  EngagementStore,
  GroupStore,
  ImportQueue,
  ImportStore,
  MemberStore,
  NotificationStore,
  PhotoStore,
  RecipeStore,
  ReportStore,
  TeaserCache,
} from "./ports.ts"
import { purgeExpiredRecipes } from "./recipes.ts"

/** Deleted Recipes purged per run. */
export const recipePurgeBatch = 200

/** Expired Notifications purged per run. */
export const notificationPurgeBatch = 500

/** Orphaned Originals purged per run. */
export const originalPurgeBatch = 100

/** Waiting-for-budget Imports resumed per run. */
export const budgetImportResumeBatch = 100

/** Expired Data Export ZIPs purged per run. */
export const exportPurgeBatch = 100

/** Expired Account Deletions / suspensions erased per run. */
export const accountPurgeBatch = 20

type CleanupTask = Effect.Effect<
  number,
  never,
  | PhotoStore
  | RecipeStore
  | NotificationStore
  | TeaserCache
  | ImportStore
  | ImportQueue
  | DataExportStore
  | MemberStore
  | EngagementStore
  | GroupStore
  | ReportStore
>

const tasks: Readonly<Record<string, CleanupTask>> = {
  deletedRecipes: purgeExpiredRecipes(recipePurgeBatch),
  notifications: purgeExpiredNotifications(notificationPurgeBatch),
  orphanedOriginals: purgeOrphanedOriginals(originalPurgeBatch),
  budgetImports: resumeDueBudgetImports(budgetImportResumeBatch),
  expiredExports: purgeExpiredExports(exportPurgeBatch),
  expiredAccounts: purgeExpiredAccounts(accountPurgeBatch),
}

/** Runs every cleanup task, logging how many items each erased or why it failed. */
export const dailyCleanup = Effect.forEach(
  Object.entries(tasks),
  ([task, run]) =>
    run.pipe(
      Effect.tap((erased) => Effect.logInfo("daily cleanup", { task, erased })),
      Effect.catchCause((cause) => Effect.logError("daily cleanup failed", { task, cause })),
    ),
  { discard: true },
).pipe(Effect.withSpan("dailyCleanup"))
