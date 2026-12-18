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

const PORT = process.env["RECIPE_DOCK_PORT"] ?? "5173"
const BASE_URL = process.env["SEED_BASE_URL"] ?? `http://localhost:${PORT}`
const SECRET = process.env["TEST_SIGNIN_SECRET"] ?? "local-test-signin-secret"

const RECIPES = JSON.parse(await readFile(new URL("./seed-dev-data.json", import.meta.url), "utf8"))

async function createSession({ sub, name, email, country }) {
  const res = await fetch(`${BASE_URL}/api/auth/test/sign-in`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-test-signin-secret": SECRET,
      origin: BASE_URL,
    },
    body: JSON.stringify({ sub, name, email }),
  })
  if (!res.ok) {
    throw new Error(`Sign-in failed for ${email}: HTTP ${res.status} ${await res.text()}`)
  }
  const setCookies = res.headers.getSetCookie?.() ?? []
  const cookieHeader = setCookies.map((c) => c.split(";")[0]).join("; ")
  const { memberId } = await res.json()

  const api = async (method, path, body) => {
    const response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        cookie: cookieHeader,
        origin: BASE_URL,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const data = response.status === 204 ? undefined : await response.json().catch(() => undefined)
    if (!response.ok) {
      throw new Error(`${method} ${path} failed (${response.status}): ${JSON.stringify(data)}`)
    }
    return data
  }

  if (country) {
    await api("PATCH", "/api/me", { displayName: name, country })
  }
  return { memberId, name, email, api }
}

async function ensureGroup(owner, name, description) {
  const existing = await owner.api("GET", "/api/me/groups")
  const found = existing.find((g) => g.name === name)
  if (found) return owner.api("GET", `/api/groups/${found.id}`)
  return owner.api("POST", "/api/groups", { name, description })
}

async function ensureMemberInGroup(member, group) {
  const existing = await member.api("GET", "/api/me/groups")
  if (existing.some((g) => g.id === group.id)) return
  await member.api("POST", `/api/invites/${group.inviteToken}/join`)
}

async function ensureRecipe(owner, existingByTitle, spec, groupIdsByName) {
  const existingId = existingByTitle.get(spec.title)
  if (existingId) return [spec.title, existingId]

  const created = await owner.api("POST", "/api/recipes", {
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
      quantity: item.quantity == null ? null : { amount: item.quantity, upTo: null },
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
  })

  if (spec.visibility) {
    const groupIds = (spec.groups ?? []).map((name) => groupIdsByName.get(name)).filter(Boolean)
    await owner.api("POST", `/api/recipes/${created.id}/publish`, {
      baseVersion: created.version,
      visibility: spec.visibility,
      groupIds,
    })
  }
  return [spec.title, created.id]
}

async function seedMemberRecipes(member, specs, groupIdsByName) {
  const existingList = await member.api("GET", "/api/recipes?pageSize=100")
  const existingByTitle = new Map(
    existingList.items.filter((r) => r.ownerId === member.memberId).map((r) => [r.title, r.id]),
  )
  return Promise.all(
    specs.map((spec) => ensureRecipe(member, existingByTitle, spec, groupIdsByName)),
  )
}

async function main() {
  console.log(`Seeding local Recipe Dock at ${BASE_URL}...`)

  const health = await fetch(`${BASE_URL}/api/health`).catch(() => null)
  if (!health || !health.ok) {
    console.error(`\nCould not reach ${BASE_URL}/api/health.`)
    console.error("Start the local dev server first with:  pnpm dev\n")
    process.exit(1)
  }

  const [aisha, bilal, sofia] = await Promise.all([
    createSession({
      sub: "dev-aisha",
      name: "Aisha Khan",
      email: "aisha@example.com",
      country: "PK",
    }),
    createSession({
      sub: "dev-bilal",
      name: "Bilal Ahmed",
      email: "bilal@example.com",
      country: "GB",
    }),
    createSession({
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

  const groupIdsByName = new Map([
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
      .filter(Boolean)
      .map((id) => aisha.api("PUT", `/api/recipes/${id}/favorite`)),
  )

  const karahiId = idsByTitle.get("Nani's Chicken Karahi")
  const soupId = idsByTitle.get("Turkish Red Lentil Soup (Mercimek)")
  if (karahiId) {
    await bilal.api("PUT", `/api/recipes/${karahiId}/like`)
    const thread = await bilal.api("GET", `/api/recipes/${karahiId}/comments`)
    if (Array.isArray(thread) && thread.length === 0) {
      await bilal.api("POST", `/api/recipes/${karahiId}/comments`, {
        text: "Made this last night — the extra ginger at the end makes all the difference!",
        parentId: null,
      })
    }
  }
  if (soupId) {
    await aisha.api("PUT", `/api/recipes/${soupId}/like`)
  }

  console.log("\nDone! Seeded:")
  console.log("  - 3 members: Aisha Khan (PK), Bilal Ahmed (GB), Sofia Rossi (IT)")
  console.log("  - 2 groups:  Family Table, Weekend Bakers")
  console.log(`  - ${idsByTitle.size} recipes across Public Feed, Groups, My Recipes, and Drafts`)
  console.log(`  - ${aishaFavorites.length} favorites for Aisha Khan`)
  console.log(`\nOpen ${BASE_URL}/sign-in and click "Sign in as Aisha (Dev)" to explore!`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
