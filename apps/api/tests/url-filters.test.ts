import {
  EMPTY_FILTERS,
  parseFiltersFromSearchParams,
  serializeFiltersToSearchParams,
  type FilterState,
} from "@dish-book/shared";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

await describe("URL filter codec", async () => {
  await it("parses empty search params into EMPTY_FILTERS", () => {
    const parsed = parseFiltersFromSearchParams("");
    assert.deepEqual(parsed, EMPTY_FILTERS);
  });

  await it("serializes and parses canonical slugged query parameters", () => {
    const state: FilterState = {
      search: "biryani",
      time: "30",
      mealType: ["Dinner", "Evening Snacks"],
      cuisine: ["Pakistani", "Middle Eastern"],
      foodCategory: ["Rice Dishes", "Snacks & Fast Food"],
      tag: ["Family Favorite", "Spicy"],
    };

    const params = serializeFiltersToSearchParams(state);
    assert.equal(params.get("q"), "biryani");
    assert.equal(params.get("maxTime"), "30");
    assert.deepEqual(params.getAll("cuisine"), ["pakistani", "middle-eastern"]);
    assert.deepEqual(params.getAll("mealType"), ["dinner", "evening-snacks"]);
    assert.deepEqual(params.getAll("foodCategory"), ["rice-dishes", "snacks-fast-food"]);
    assert.deepEqual(params.getAll("tag"), ["Family Favorite", "Spicy"]);

    const roundTripped = parseFiltersFromSearchParams(params);
    assert.deepEqual(roundTripped, state);
  });

  await it("accepts canonical display names, comma-separated values, and deduplicates", () => {
    const parsed = parseFiltersFromSearchParams(
      "?cuisine=Pakistani,italian&cuisine=pakistani&mealType=Dinner&maxTime=gt60&tag=Spicy&tag=Spicy",
    );

    assert.deepEqual(parsed, {
      search: "",
      time: "gt60",
      mealType: ["Dinner"],
      cuisine: ["Pakistani", "Italian"],
      foodCategory: [],
      tag: ["Spicy"],
    });
  });

  await it("ignores invalid curated values and invalid time thresholds", () => {
    const parsed = parseFiltersFromSearchParams(
      "?cuisine=martian&cuisine=pakistani&mealType=brunch&foodCategory=unknown&maxTime=999&q=%20%20",
    );

    assert.deepEqual(parsed, {
      search: "",
      time: null,
      mealType: [],
      cuisine: ["Pakistani"],
      foodCategory: [],
      tag: [],
    });
  });
});
