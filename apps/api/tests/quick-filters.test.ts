import { DEFAULT_QUICK_FILTERS, type QuickFiltersResponse } from "@dish-book/shared";
import { eq } from "drizzle-orm";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { recipesTable } from "../src/db/schema.js";
import {
  createTestContext,
  createUserWithSession,
  insertTestRecipe,
  type TestContext,
} from "./test-helpers.js";

await describe("Quick Filters API (/api/v1/quick-filters)", async () => {
  let ctx: TestContext;
  let alice: { userId: string; cookie: string };
  let bob: { userId: string; cookie: string };

  beforeEach(async () => {
    ctx = await createTestContext();
    alice = await createUserWithSession(ctx.db, { email: "alice@example.com", firstName: "Alice" });
    bob = await createUserWithSession(ctx.db, { email: "bob@example.com", firstName: "Bob" });
  });

  afterEach(() => {
    ctx.cleanup();
  });

  await it("requires authentication", async () => {
    const res = await ctx.app.request("/api/v1/quick-filters");
    assert.equal(res.status, 401);
  });

  await it("returns default Quick Filters for a new user", async () => {
    const res = await ctx.app.request("/api/v1/quick-filters", {
      headers: { cookie: alice.cookie },
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as QuickFiltersResponse;

    assert.equal(body.customized, false);
    assert.deepEqual(
      body.items.map((c) => c.id),
      DEFAULT_QUICK_FILTERS.map((c) => c.id),
    );
  });

  await it("persists custom Quick Filters and order per user, including 0-recipe curated options", async () => {
    const putRes = await ctx.app.request("/api/v1/quick-filters", {
      method: "PUT",
      headers: {
        cookie: alice.cookie,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        items: [
          { group: "cuisine", value: "Japanese" },
          { group: "time", value: "15" },
          { group: "foodCategory", value: "Baby & Toddler Food" },
        ],
      }),
    });
    assert.equal(putRes.status, 200);

    const aliceGet = await ctx.app.request("/api/v1/quick-filters", {
      headers: { cookie: alice.cookie },
    });
    const aliceBody = (await aliceGet.json()) as QuickFiltersResponse;
    assert.equal(aliceBody.customized, true);
    assert.deepEqual(
      aliceBody.items.map((c) => c.id),
      ["cuisine:Japanese", "time:15", "foodCategory:Baby & Toddler Food"],
    );

    // Bob still sees defaults
    const bobGet = await ctx.app.request("/api/v1/quick-filters", {
      headers: { cookie: bob.cookie },
    });
    const bobBody = (await bobGet.json()) as QuickFiltersResponse;
    assert.equal(bobBody.customized, false);
    assert.equal(bobBody.items.length, DEFAULT_QUICK_FILTERS.length);
  });

  await it("rejects invalid curated facet values with 400", async () => {
    const res = await ctx.app.request("/api/v1/quick-filters", {
      method: "PUT",
      headers: {
        cookie: alice.cookie,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        items: [{ group: "cuisine", value: "Martian" }],
      }),
    });
    assert.equal(res.status, 400);
  });

  await it("resets back to default Quick Filters via DELETE", async () => {
    await ctx.app.request("/api/v1/quick-filters", {
      method: "PUT",
      headers: {
        cookie: alice.cookie,
        "content-type": "application/json",
      },
      body: JSON.stringify({ items: [{ group: "cuisine", value: "Pakistani" }] }),
    });

    const delRes = await ctx.app.request("/api/v1/quick-filters", {
      method: "DELETE",
      headers: { cookie: alice.cookie },
    });
    assert.equal(delRes.status, 200);
    const body = (await delRes.json()) as QuickFiltersResponse;

    assert.equal(body.customized, false);
    assert.deepEqual(
      body.items.map((c) => c.id),
      DEFAULT_QUICK_FILTERS.map((c) => c.id),
    );
  });

  await it("auto-cleans pinned Tags that no longer exist on any accessible recipe", async () => {
    const recipeId = await insertTestRecipe(ctx.db, {
      ownerId: alice.userId,
      title: "Pumpkin Tart",
      tags: ["Seasonal"],
    });

    await ctx.app.request("/api/v1/quick-filters", {
      method: "PUT",
      headers: {
        cookie: alice.cookie,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        items: [
          { group: "cuisine", value: "Pakistani" },
          { group: "tag", value: "Seasonal" },
        ],
      }),
    });

    // While recipe exists, Seasonal tag chip is returned
    const beforeRes = await ctx.app.request("/api/v1/quick-filters", {
      headers: { cookie: alice.cookie },
    });
    const beforeBody = (await beforeRes.json()) as QuickFiltersResponse;
    assert.deepEqual(
      beforeBody.items.map((c) => c.id),
      ["cuisine:Pakistani", "tag:Seasonal"],
    );

    // Delete the recipe -> no accessible recipe has tag "Seasonal" anymore
    await ctx.db.delete(recipesTable).where(eq(recipesTable.id, recipeId));

    // Pinned Tag is automatically cleaned up, while 0-recipe curated Cuisine stays
    const afterRes = await ctx.app.request("/api/v1/quick-filters", {
      headers: { cookie: alice.cookie },
    });
    const afterBody = (await afterRes.json()) as QuickFiltersResponse;
    assert.deepEqual(
      afterBody.items.map((c) => c.id),
      ["cuisine:Pakistani"],
    );
  });
});
