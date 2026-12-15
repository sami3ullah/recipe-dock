import type { RecipesListResponse } from "@dish-book/shared";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  createTestContext,
  createUserWithSession,
  insertTestRecipe,
  type TestContext,
} from "./test-helpers.js";

await describe("GET /api/v1/recipes", async () => {
  let ctx: TestContext;
  let alice: { userId: string; cookie: string };
  let bob: { userId: string; cookie: string };

  beforeEach(async () => {
    ctx = await createTestContext();
    alice = await createUserWithSession(ctx.db, { email: "alice@example.com", firstName: "Alice" });
    bob = await createUserWithSession(ctx.db, { email: "bob@example.com", firstName: "Bob" });

    // Alice's authored recipes
    await insertTestRecipe(ctx.db, {
      ownerId: alice.userId,
      title: "Karachi Chicken Biryani",
      prepMinutes: 25,
      cookMinutes: 50,
      mealTypes: ["Lunch", "Dinner"],
      cuisines: ["Pakistani"],
      foodCategories: ["Rice Dishes", "Main Course"],
      tags: ["Spicy", "Weekend"],
    });

    await insertTestRecipe(ctx.db, {
      ownerId: alice.userId,
      title: "Quick Chicken Karahi",
      prepMinutes: 10,
      cookMinutes: 18,
      mealTypes: ["Dinner"],
      cuisines: ["Pakistani"],
      foodCategories: ["Main Course"],
      tags: ["Spicy", "Weeknight"],
    });

    await insertTestRecipe(ctx.db, {
      ownerId: alice.userId,
      title: "15-Minute Cacio e Pepe",
      prepMinutes: null,
      cookMinutes: 15, // fallback to cookMinutes only
      mealTypes: ["Lunch", "Dinner"],
      cuisines: ["Italian"],
      foodCategories: ["Pasta"],
      tags: ["Weeknight"],
    });

    await insertTestRecipe(ctx.db, {
      ownerId: alice.userId,
      title: "No-Time Heirloom Bread",
      prepMinutes: null,
      cookMinutes: null, // total time is null
      mealTypes: ["Breakfast"],
      cuisines: ["British"],
      foodCategories: ["Breads & Parathas"],
      tags: ["Heirloom"],
    });

    // Bob's shared recipe with Alice
    await insertTestRecipe(ctx.db, {
      ownerId: bob.userId,
      title: "Turkish Menemen",
      prepMinutes: 10,
      cookMinutes: null, // fallback to prepMinutes only
      mealTypes: ["Breakfast"],
      cuisines: ["Turkish"],
      foodCategories: ["Main Course"],
      tags: ["One Pan"],
      sharedWith: [alice.userId],
    });

    // Bob's private recipe (not shared with Alice)
    await insertTestRecipe(ctx.db, {
      ownerId: bob.userId,
      title: "Secret Mexican Tacos",
      prepMinutes: 10,
      cookMinutes: 10,
      mealTypes: ["Dinner"],
      cuisines: ["Mexican"],
      foodCategories: ["Snacks & Fast Food"],
      tags: ["Secret"],
    });
  });

  afterEach(() => {
    ctx.cleanup();
  });

  await it("requires authentication", async () => {
    const res = await ctx.app.request("/api/v1/recipes");
    assert.equal(res.status, 401);
  });

  await it("scopes results to authored and shared recipes only", async () => {
    const res = await ctx.app.request("/api/v1/recipes", {
      headers: { cookie: alice.cookie },
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as RecipesListResponse;

    assert.equal(body.totalAccessible, 5);
    assert.equal(body.total, 5);
    const titles = new Set(body.items.map((r) => r.title));
    assert.ok(titles.has("Karachi Chicken Biryani"));
    assert.ok(titles.has("Turkish Menemen"));
    assert.ok(!titles.has("Secret Mexican Tacos"));

    const shared = body.items.find((r) => r.title === "Turkish Menemen");
    assert.equal(shared?.sharedBy, "Bob");
  });

  await it("supports OR within the same attribute and AND across different attributes + search", async () => {
    // OR within cuisine: Pakistani OR Italian
    const orRes = await ctx.app.request("/api/v1/recipes?cuisine=pakistani&cuisine=italian", {
      headers: { cookie: alice.cookie },
    });
    const orBody = (await orRes.json()) as RecipesListResponse;
    assert.equal(orBody.total, 3);

    // AND across cuisine + mealType + maxTime
    const andRes = await ctx.app.request(
      "/api/v1/recipes?cuisine=pakistani&mealType=dinner&maxTime=30",
      { headers: { cookie: alice.cookie } },
    );
    const andBody = (await andRes.json()) as RecipesListResponse;
    assert.deepEqual(
      andBody.items.map((r) => r.title),
      ["Quick Chicken Karahi"],
    );

    // AND with search query
    const searchRes = await ctx.app.request("/api/v1/recipes?cuisine=pakistani&q=biryani", {
      headers: { cookie: alice.cookie },
    });
    const searchBody = (await searchRes.json()) as RecipesListResponse;
    assert.deepEqual(
      searchBody.items.map((r) => r.title),
      ["Karachi Chicken Biryani"],
    );
  });

  await it("evaluates single-select Time Filter against Total Time with single-field fallback and null exclusion", async () => {
    // <= 15 min: matches Cacio e Pepe (cook=15) and Turkish Menemen (prep=10), excludes No-Time Heirloom Bread
    const under15Res = await ctx.app.request("/api/v1/recipes?maxTime=15", {
      headers: { cookie: alice.cookie },
    });
    const under15 = (await under15Res.json()) as RecipesListResponse;
    assert.deepEqual(under15.items.map((r) => r.title).toSorted(), [
      "15-Minute Cacio e Pepe",
      "Turkish Menemen",
    ]);

    // > 1 hr: matches Biryani (75 min) only
    const over60Res = await ctx.app.request("/api/v1/recipes?maxTime=gt60", {
      headers: { cookie: alice.cookie },
    });
    const over60 = (await over60Res.json()) as RecipesListResponse;
    assert.deepEqual(
      over60.items.map((r) => r.title),
      ["Karachi Chicken Biryani"],
    );
  });

  await it("supports pagination and hides 0-recipe options from Filter view availableOptions", async () => {
    const res = await ctx.app.request("/api/v1/recipes?page=2&pageSize=2", {
      headers: { cookie: alice.cookie },
    });
    const body = (await res.json()) as RecipesListResponse;

    assert.equal(body.page, 2);
    assert.equal(body.pageSize, 2);
    assert.equal(body.total, 5);
    assert.equal(body.totalPages, 3);
    assert.equal(body.items.length, 2);

    // Mexican is only on Bob's unshared recipe -> 0 accessible recipes -> hidden
    assert.ok(!body.availableOptions.cuisine.includes("Mexican"));
    assert.ok(body.availableOptions.cuisine.includes("Pakistani"));
    assert.ok(body.availableOptions.cuisine.includes("Turkish"));
    // Tags from Bob's unshared recipe are hidden
    assert.ok(!body.accessibleTags.includes("Secret"));
    assert.ok(body.accessibleTags.includes("Spicy"));
  });
});
