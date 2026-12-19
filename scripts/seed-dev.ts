#!/usr/bin/env node
/**
 * Seeds the running local dev server with realistic dummy members, groups,
 * recipes (spanning all time thresholds, cuisines, meal types, food categories,
 * tags, and visibility levels), favorites, likes, and comments.
 *
 * Usage:
 *   1. Start the dev server:  pnpm dev
 *   2. Run the seed script:   pnpm seed
 *
 * Safe to run more than once — skips recipes and groups that already exist.
 */
import { readFile } from "node:fs/promises"

import {
  createSession,
  type RecipeContentPayload,
  type SeedGroupDetail,
  type SeedSession,
} from "./seed-dev-client.ts"
import { parseSeedData, type SeedRecipeSpec } from "./seed-dev-parse.ts"

const PORT = process.env["RECIPE_DOCK_PORT"] ?? "5173"
const BASE_URL = process.env["SEED_BASE_URL"] ?? `http://localhost:${PORT}`
const SECRET = process.env["TEST_SIGNIN_SECRET"] ?? "local-test-signin-secret"

const RECIPES = parseSeedData(
  JSON.parse(await readFile(new URL("./seed-dev-data.json", import.meta.url), "utf8")),
)

async function ensureGroup(
  owner: SeedSession,
  name: string,
  description: string,
): Promise<SeedGroupDetail> {
  const existing = await owner.listMyGroups()
  const found = existing.find((g) => g.name === name)
  if (found !== undefined) return owner.getGroup(found.id)
  return owner.createGroup({ name, description })
}

async function ensureMemberInGroup(member: SeedSession, group: SeedGroupDetail): Promise<void> {
  const existing = await member.listMyGroups()
  if (existing.some((g) => g.id === group.id)) return
  await member.joinInvite(group.inviteToken)
}

function buildRecipePayload(spec: SeedRecipeSpec): RecipeContentPayload {
  return {
    title: spec.title,
    description: spec.description,
    yield: spec.yield,
    totalTime: spec.totalTime,
    prepMinutes: spec.prepMinutes ?? null,
    cookMinutes: spec.cookMinutes ?? null,
    ingredientSections: [],
    ingredients: spec.ingredients.map((item, idx) => ({
      id: `i${idx + 1}`,
      sectionId: null,
      quantity: item.quantity === undefined ? null : { amount: item.quantity, upTo: null },
      unit: item.unit ?? null,
      name: item.name,
      note: item.note ?? "",
      optional: false,
      linkedRecipeId: null,
    })),
    steps: spec.steps.map((text, idx) => ({ id: `s${idx + 1}`, text, ingredients: [] })),
    tips: [],
    mealTypes: spec.mealTypes,
    cuisines: spec.cuisines,
    foodCategories: spec.foodCategories,
    tags: spec.tags,
  }
}

async function ensureRecipe(
  owner: SeedSession,
  existingByTitle: ReadonlyMap<string, string>,
  spec: SeedRecipeSpec,
  groupIdsByName: ReadonlyMap<string, string>,
): Promise<readonly [string, string]> {
  const existingId = existingByTitle.get(spec.title)
  if (existingId !== undefined) return [spec.title, existingId]

  const created = await owner.createRecipe(buildRecipePayload(spec))

  if (spec.visibility !== undefined) {
    const groupIds = (spec.groups ?? [])
      .map((name) => groupIdsByName.get(name))
      .filter((id): id is string => id !== undefined)
    await owner.publishRecipe(created.id, {
      baseVersion: created.version,
      visibility: spec.visibility,
      groupIds,
    })
  }
  return [spec.title, created.id]
}

async function seedMemberRecipes(
  member: SeedSession,
  specs: ReadonlyArray<SeedRecipeSpec>,
  groupIdsByName: ReadonlyMap<string, string>,
): Promise<ReadonlyArray<readonly [string, string]>> {
  const existingList = await member.listRecipes()
  const existingByTitle = new Map(
    existingList.filter((r) => r.ownerId === member.memberId).map((r) => [r.title, r.id]),
  )
  return Promise.all(
    specs.map((spec) => ensureRecipe(member, existingByTitle, spec, groupIdsByName)),
  )
}

async function main(): Promise<void> {
  console.log(`Seeding local Recipe Dock at ${BASE_URL}...`)

  const health = await fetch(`${BASE_URL}/api/health`).catch(() => null)
  if (health === null || !health.ok) {
    const detail = health === null ? "connection refused" : `HTTP ${health.status}`
    console.error(`\nCould not reach ${BASE_URL}/api/health (${detail}).`)
    console.error("Start the local dev server first with:  pnpm dev\n")
    process.exit(1)
  }

  const [aisha, bilal, sofia] = await Promise.all([
    createSession(BASE_URL, SECRET, {
      sub: "dev-aisha",
      name: "Aisha Khan",
      email: "aisha@example.com",
      country: "PK",
    }),
    createSession(BASE_URL, SECRET, {
      sub: "dev-bilal",
      name: "Bilal Ahmed",
      email: "bilal@example.com",
      country: "GB",
    }),
    createSession(BASE_URL, SECRET, {
      sub: "dev-sofia",
      name: "Sofia Rossi",
      email: "sofia@example.com",
      country: "IT",
    }),
  ])

  const [familyGroup, bakersGroup] = await Promise.all([
    ensureGroup(
      aisha,
      "Family Table",
      "Sunday dinners, Eid feasts, and recipes passed down from Nani.",
    ),
    ensureGroup(
      bilal,
      "Weekend Bakers",
      "Breads, parathas, focaccia, and slow-ferment experiments.",
    ),
  ])

  await Promise.all([
    ensureMemberInGroup(bilal, familyGroup),
    ensureMemberInGroup(sofia, familyGroup),
    ensureMemberInGroup(aisha, bakersGroup),
  ])

  const groupIdsByName = new Map<string, string>([
    ["Family Table", familyGroup.id],
    ["Weekend Bakers", bakersGroup.id],
  ])

  const seededEntries = (
    await Promise.all([
      seedMemberRecipes(aisha, RECIPES.aisha, groupIdsByName),
      seedMemberRecipes(bilal, RECIPES.bilal, groupIdsByName),
      seedMemberRecipes(sofia, RECIPES.sofia, groupIdsByName),
    ])
  ).flat()
  const idsByTitle = new Map(seededEntries)

  const aishaFavorites = [
    "15-Minute Cacio e Pepe",
    "Turkish Red Lentil Soup (Mercimek)",
    "Crispy Miso Glazed Salmon Rice Bowl",
    "Burnt Basque Cheesecake",
    "Charred Corn & Avocado Street Salad",
    "Bilal's Overnight Focaccia",
  ]
  await Promise.all(
    aishaFavorites
      .map((title) => idsByTitle.get(title))
      .filter((id): id is string => id !== undefined)
      .map((id) => aisha.favoriteRecipe(id)),
  )

  const karahiId = idsByTitle.get("Nani's Chicken Karahi")
  const soupId = idsByTitle.get("Turkish Red Lentil Soup (Mercimek)")
  if (karahiId !== undefined) {
    await bilal.likeRecipe(karahiId)
    if ((await bilal.countComments(karahiId)) === 0) {
      await bilal.createComment(karahiId, {
        text: "Made this last night — the extra ginger at the end makes all the difference!",
        parentId: null,
      })
    }
  }
  if (soupId !== undefined) {
    await aisha.likeRecipe(soupId)
  }

  console.log("\nDone! Seeded:")
  console.log("  - 3 members: Aisha Khan (PK), Bilal Ahmed (GB), Sofia Rossi (IT)")
  console.log("  - 2 groups:  Family Table, Weekend Bakers")
  console.log(`  - ${idsByTitle.size} recipes across Public Feed, Groups, My Recipes, and Drafts`)
  console.log(`  - ${aishaFavorites.length} favorites for Aisha Khan`)
  console.log(`\nOpen ${BASE_URL}/sign-in and click "Sign in as Aisha (Dev)" to explore!`)
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
