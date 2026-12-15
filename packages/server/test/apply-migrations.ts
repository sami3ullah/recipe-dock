import { applyD1Migrations } from "cloudflare:test"
import { env } from "cloudflare:workers"

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)

// With `isolate: false`, Vitest reuses Workers across test files. Wipe all user
// tables and R2 objects before each file so every file starts from a clean slate.
const { results } = await env.DB.prepare(
  "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'd1_migrations'",
).all<{ name: string; sql: string | null }>()

const virtualPrefixes = results
  .filter((row) => row.sql?.toUpperCase().startsWith("CREATE VIRTUAL TABLE") === true)
  .map((row) => `${row.name}_`)

const tablesToClear = results
  .map((row) => row.name)
  .filter((name) => !virtualPrefixes.some((prefix) => name.startsWith(prefix)))

if (tablesToClear.length > 0) {
  await env.DB.batch([
    env.DB.prepare("PRAGMA defer_foreign_keys = ON"),
    ...tablesToClear.map((name) => env.DB.prepare(`DELETE FROM "${name.replaceAll('"', '""')}"`)),
  ])
}

const clearBucket = async (cursor?: string): Promise<void> => {
  const listed = await env.PHOTOS.list(cursor === undefined ? {} : { cursor })
  if (listed.objects.length > 0) {
    await env.PHOTOS.delete(listed.objects.map((o) => o.key))
  }
  if (listed.truncated) {
    await clearBucket(listed.cursor)
  }
}

await clearBucket()
