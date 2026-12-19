/**
 * Effect Schemas and use cases for structured recipe filtering and per-Member
 * customizable Quick Filters.
 */
import { Effect, Option } from "effect"
import * as Schema from "effect/Schema"

import { viewMemberProfile } from "./account.ts"
import { Country } from "./country.ts"
import { GroupNotAvailable, type GroupId } from "./group.ts"
import type { MemberId } from "./member.ts"
import { GroupStore, QuickFilterStore, RecipeStore } from "./ports.ts"
import { PhotoId, RecipeId, RecipeState, Tag, TotalTime, Visibility, Yield } from "./recipe.ts"
import {
  CUISINES,
  FACET_GROUPS,
  FOOD_CATEGORIES,
  isValidQuickFilter,
  MEAL_TYPES,
  TIME_THRESHOLDS,
  type FilterState,
  type QuickFilterInput,
} from "./recipe-filters.ts"

export const FacetGroupSchema = Schema.Literals(FACET_GROUPS)
export const TimeThresholdSchema = Schema.Literals(TIME_THRESHOLDS)
export const MealTypeSchema = Schema.Literals(MEAL_TYPES)
export const CuisineSchema = Schema.Literals(CUISINES)
export const FoodCategorySchema = Schema.Literals(FOOD_CATEGORIES)

export const QuickFilterChipSchema = Schema.Struct({
  id: Schema.String,
  group: FacetGroupSchema,
  value: Schema.String,
  label: Schema.String,
})

export const QuickFilterInputSchema = Schema.Struct({
  group: FacetGroupSchema,
  value: Schema.Trim.check(Schema.isMinLength(1), Schema.isMaxLength(80)),
}).check(
  Schema.makeFilter(
    (item) => isValidQuickFilter(item) || `Invalid ${item.group} value: ${item.value}`,
  ),
)

export const UpdateQuickFiltersRequest = Schema.Struct({
  items: Schema.Array(QuickFilterInputSchema).check(Schema.isMaxLength(50)),
})

export const QuickFiltersResponseSchema = Schema.Struct({
  items: Schema.Array(QuickFilterChipSchema),
  customized: Schema.Boolean,
})
export type QuickFiltersResponse = typeof QuickFiltersResponseSchema.Type

export const AvailableFacetOptionsSchema = Schema.Struct({
  time: Schema.Array(TimeThresholdSchema),
  mealType: Schema.Array(MealTypeSchema),
  cuisine: Schema.Array(CuisineSchema),
  foodCategory: Schema.Array(FoodCategorySchema),
  tag: Schema.Array(Schema.String),
})

export const FilteredRecipeSummary = Schema.Struct({
  id: RecipeId,
  ownerId: Schema.String,
  authorName: Schema.String,
  authorCountry: Schema.NullOr(Country),
  title: Schema.String,
  description: Schema.String,
  yield: Schema.NullOr(Yield),
  prepMinutes: Schema.NullOr(Schema.Int),
  cookMinutes: Schema.NullOr(Schema.Int),
  totalTime: Schema.NullOr(TotalTime),
  totalMinutes: Schema.NullOr(Schema.Int),
  mealTypes: Schema.Array(MealTypeSchema),
  cuisines: Schema.Array(CuisineSchema),
  foodCategories: Schema.Array(FoodCategorySchema),
  tags: Schema.Array(Tag),
  coverPhotoId: Schema.NullOr(PhotoId),
  state: RecipeState,
  visibility: Schema.NullOr(Visibility),
  sharedBy: Schema.NullOr(Schema.String),
  updatedAt: Schema.Int,
})
export type FilteredRecipeSummary = typeof FilteredRecipeSummary.Type

export type RecipeFilterScope =
  | { readonly kind: "accessible" }
  | { readonly kind: "favorites" }
  | { readonly kind: "public" }
  | { readonly kind: "group"; readonly groupId: GroupId }
  | { readonly kind: "member"; readonly memberId: MemberId }

export const FilteredRecipesResponseSchema = Schema.Struct({
  items: Schema.Array(FilteredRecipeSummary),
  total: Schema.Int,
  totalAccessible: Schema.Int,
  page: Schema.Int,
  pageSize: Schema.Int,
  totalPages: Schema.Int,
  availableOptions: AvailableFacetOptionsSchema,
  accessibleTags: Schema.Array(Schema.String),
})
export type FilteredRecipesResponse = typeof FilteredRecipesResponseSchema.Type

/** Reads the Member's pinned Quick Filters, auto-cleaning orphaned pinned Tags. */
export const myQuickFilters = Effect.fn("myQuickFilters")(function* (member: MemberId) {
  return yield* (yield* QuickFilterStore).get(member)
})

/** Replaces and persists the Member's pinned Quick Filters in order. */
export const saveMyQuickFilters = Effect.fn("saveMyQuickFilters")(function* (
  member: MemberId,
  items: ReadonlyArray<QuickFilterInput>,
) {
  return yield* (yield* QuickFilterStore).save(member, items)
})

/** Resets the Member's Quick Filters back to system defaults. */
export const resetMyQuickFilters = Effect.fn("resetMyQuickFilters")(function* (member: MemberId) {
  return yield* (yield* QuickFilterStore).reset(member)
})

/** Lists Recipes in the given scope matching structured filters + pagination. */
export const listFilteredRecipes = Effect.fn("listFilteredRecipes")(function* (
  member: MemberId,
  filters: FilterState,
  pagination: { readonly page: number; readonly pageSize: number },
  scope: RecipeFilterScope = { kind: "accessible" },
) {
  switch (scope.kind) {
    case "accessible":
    case "favorites":
    case "public":
      break
    case "group": {
      const groups = yield* GroupStore
      const group = yield* groups.find(scope.groupId)
      if (Option.isNone(group)) return yield* new GroupNotAvailable()
      const members = yield* groups.members(scope.groupId)
      if (!members.some(({ memberId }) => memberId === member))
        return yield* new GroupNotAvailable()
      break
    }
    case "member":
      yield* viewMemberProfile(scope.memberId)
      break
  }
  return yield* (yield* RecipeStore).listAccessibleFiltered(member, filters, pagination, scope)
})
