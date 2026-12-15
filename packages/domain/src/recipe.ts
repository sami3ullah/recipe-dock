import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import * as SchemaGetter from "effect/SchemaGetter"

import { GroupId } from "./group.ts"
import { groupLimits } from "./group-limits.ts"
import { ImportId, OriginalId } from "./import-ids.ts"
import { MemberId } from "./member.ts"
import { sharingProblem } from "./recipe-access.ts"
import { CUISINES, FOOD_CATEGORIES, MEAL_TYPES } from "./recipe-filters.ts"
import { storageLimits, tipLimits, yieldLimits } from "./recipe-limits.ts"
import { normalTag, tagLimits } from "./recipe-tags.ts"
import { totalTimeMinutes, totalTimeRangeIds } from "./recipe-total-time.ts"
import { units } from "./recipe-units.ts"

export const RecipeId = Schema.String.pipe(Schema.brand("RecipeId"))
export type RecipeId = typeof RecipeId.Type

/**
 * Free text inside a Recipe, trimmed. Only capped at the storage limit here:
 * a Draft may break the Publish Check limits, which `publishChecks` enforces.
 */
const Text = Schema.Trim.check(Schema.isMaxLength(storageLimits.text))

const List = <S extends Schema.Top>(item: S) =>
  Schema.Array(item).check(Schema.isMaxLength(storageLimits.list))

/** A part's id within one Recipe (an Ingredient, Step or Ingredient Section), made by the editor. */
export const PartId = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64))
export type PartId = typeof PartId.Type

export const Unit = Schema.Literals(units)
export type Unit = typeof Unit.Type

export const TotalTime = Schema.Literals(totalTimeMinutes)
export type TotalTime = typeof TotalTime.Type

export const TotalTimeFilter = Schema.Literals(totalTimeRangeIds)
export type TotalTimeFilter = typeof TotalTimeFilter.Type

const Amount = Schema.Finite.check(Schema.isGreaterThan(0), Schema.isLessThan(100_000))

/** An amount, or a range like "2-3" (`{ amount: 2, upTo: 3 }`). Absent for "to taste". */
export const Quantity = Schema.Struct({
  amount: Amount,
  upTo: Schema.NullOr(Amount),
}).check(
  Schema.makeFilter((q) => q.upTo === null || q.upTo > q.amount || "a range must go upwards"),
)
export type Quantity = typeof Quantity.Type

/** How much a Recipe makes: "4 servings", "2 pizzas", "1 jar". */
export const Yield = Schema.Struct({
  count: Schema.Int.check(Schema.isBetween({ minimum: yieldLimits.min, maximum: yieldLimits.max })),
  noun: Schema.Trim.check(Schema.isMinLength(1), Schema.isMaxLength(yieldLimits.noun)),
})
export type Yield = typeof Yield.Type

/** A named heading over some Ingredients, such as "For the garnish". */
export const IngredientSection = Schema.Struct({ id: PartId, name: Text })
export type IngredientSection = typeof IngredientSection.Type

export const Ingredient = Schema.Struct({
  id: PartId,
  sectionId: Schema.NullOr(PartId),
  quantity: Schema.NullOr(Quantity),
  unit: Schema.NullOr(Unit),
  name: Text,
  note: Text,
  optional: Schema.Boolean,
  /** A Recipe that shows how to make this Ingredient. */
  linkedRecipeId: Schema.NullOr(RecipeId),
})
export type Ingredient = typeof Ingredient.Type

/** An Ingredient a Step uses, with the amount used in that Step if it isn't all of it. */
export const StepIngredient = Schema.Struct({
  ingredientId: PartId,
  amount: Schema.NullOr(Quantity),
})
export type StepIngredient = typeof StepIngredient.Type

/** Absent on the wire means empty, so Recipes and clients from before a list existed still read. */
const NoneIfAbsent = <S extends Schema.Top>(list: S) =>
  list.pipe(Schema.withDecodingDefaultKey(Effect.succeed([])))

export const TipKind = Schema.Literals(["advice", "warning"])
export type TipKind = typeof TipKind.Type

/** The owner's advice, or a Warning against a mistake that can spoil the dish. */
export const Tip = Schema.Struct({
  id: PartId,
  kind: TipKind,
  text: Schema.Trim.check(Schema.isMaxLength(tipLimits.text)),
})
export type Tip = typeof Tip.Type

export const Step = Schema.Struct({
  id: PartId,
  text: Text,
  ingredients: List(StepIngredient),
  tips: NoneIfAbsent(List(Tip)),
  /** 0-based indices of detected Timers in `text` that the owner switched off. */
  disabledTimers: NoneIfAbsent(List(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)))),
})
export type Step = typeof Step.Type

/** A Tag as typed: kept trimmed and lowercased, up to 30 characters. */
export const Tag = Schema.String.pipe(
  Schema.decode({
    decode: SchemaGetter.transform(normalTag),
    encode: SchemaGetter.transform((tag: string) => tag),
  }),
).check(Schema.isMinLength(1), Schema.isMaxLength(tagLimits.length))
export type Tag = typeof Tag.Type

/** A Cover Photo, stored as JPEG copies under its owner (see `photos.ts`). */
export const PhotoId = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("PhotoId"))
export type PhotoId = typeof PhotoId.Type

const Minutes = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 10_080 }))

/** Everything the owner writes. A Draft may break any Publish Check. */
export const RecipeContent = Schema.Struct({
  title: Text,
  description: Text,
  yield: Schema.NullOr(Yield),
  totalTime: Schema.NullOr(TotalTime),
  prepMinutes: Schema.NullOr(Minutes).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
  cookMinutes: Schema.NullOr(Minutes).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
  ingredientSections: List(IngredientSection),
  ingredients: List(Ingredient),
  steps: List(Step),
  /** Recipe Tips, for the whole Recipe rather than one Step. */
  tips: NoneIfAbsent(List(Tip)),
  mealTypes: NoneIfAbsent(Schema.Array(Schema.Literals(MEAL_TYPES)).check(Schema.isUnique())),
  cuisines: NoneIfAbsent(Schema.Array(Schema.Literals(CUISINES)).check(Schema.isUnique())),
  foodCategories: NoneIfAbsent(
    Schema.Array(Schema.Literals(FOOD_CATEGORIES)).check(Schema.isUnique()),
  ),
  tags: NoneIfAbsent(
    Schema.Array(Tag).check(Schema.isMaxLength(tagLimits.count), Schema.isUnique()),
  ),
  coverPhotoId: Schema.NullOr(PhotoId).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
})
export type RecipeContent = typeof RecipeContent.Type

export const RecipeState = Schema.Literals(["draft", "published"])
export type RecipeState = typeof RecipeState.Type

/**
 * Who may see a Published Recipe: Private (owner only), Group (members of
 * its Groups) or Public (every Member). A Public Recipe may also be shared to
 * Groups, which only decides the Group Pages that list it.
 */
export const Visibility = Schema.Literals(["private", "group", "public"])
export type Visibility = typeof Visibility.Type

/** The Groups a Recipe is shared to, each at most once. */
export const GroupIds = Schema.Array(GroupId).check(
  Schema.isMaxLength(groupLimits.groupsPerMember),
  Schema.makeFilter(
    (ids) => new Set(ids).size === ids.length || "a Recipe is shared to each Group once",
  ),
)

/**
 * The owner's sharing choice: a Visibility and its Groups. Group Visibility
 * needs at least one Group; a Private Recipe is shared to none.
 */
export const Sharing = Schema.Struct({ visibility: Visibility, groupIds: GroupIds }).check(
  Schema.makeFilter(({ visibility, groupIds }) => sharingProblem(visibility, groupIds) ?? true),
)
export type Sharing = typeof Sharing.Type

const Millis = Schema.Int

/** Which field of an imported Draft the AiReader was uncertain about or guessed. */
export const MarkedSpotField = Schema.Literals([
  "title",
  "yield",
  "totalTime",
  "ingredient",
  "step",
  "tip",
])
export type MarkedSpotField = typeof MarkedSpotField.Type

export const MarkedSpotReason = Schema.Literals(["uncertain", "guessed"])
export type MarkedSpotReason = typeof MarkedSpotReason.Type

/**
 * One uncertain or guessed value from an Import, shown with a small amber dot
 * and "Not sure we read this right", and walked in "Check first".
 */
export const MarkedSpot = Schema.Struct({
  id: PartId,
  field: MarkedSpotField,
  /** Ingredient, Step or Tip id when `field` is `"ingredient" | "step" | "tip"`. */
  partId: Schema.NullOr(PartId),
  reason: MarkedSpotReason,
  /** Cut-out line or excerpt from the Original, or null when guessed / absent. */
  originalExcerpt: Schema.NullOr(Schema.String),
  /** 1-based page number when Original is photos, or null. */
  originalPage: Schema.NullOr(Schema.Int),
})
export type MarkedSpot = typeof MarkedSpot.Type

export const Recipe = Schema.Struct({
  id: RecipeId,
  ownerId: MemberId,
  ...RecipeContent.fields,
  state: RecipeState,
  /** The chosen Visibility. Null until first published; kept while unpublished, for republishing. */
  visibility: Schema.NullOr(Visibility),
  /** The Groups it is shared to (Group or Public Visibility). Kept while unpublished, for republishing. */
  groupIds: GroupIds,
  /** Bumped on every write; a save names the version it was based on. */
  version: Schema.Int,
  createdAt: Millis,
  /** Drives My Recipes order and "Updated <date>". */
  updatedAt: Millis,
  firstPublishedAt: Schema.NullOr(Millis),
  /** Set once, the first time the Recipe became Public. Orders the Public Feed. */
  firstPublicAt: Schema.NullOr(Millis),
  /** The latest publish, which makes its Visibility and Groups the owner's last-used choice. */
  lastPublishedAt: Schema.NullOr(Millis),
  /**
   * Set while the Recipe is a Deleted Recipe, in Recently deleted. It keeps
   * its state and Visibility underneath, for restoring.
   */
  deletedAt: Schema.NullOr(Millis),
  /**
   * Set while a Moderator has hidden this Recipe. Survives unpublish,
   * Visibility changes, delete and restore; cleared only when a Moderator
   * restores it.
   */
  moderatorHiddenAt: Schema.NullOr(Millis),
  moderatorHideReason: Schema.NullOr(Schema.String),
  /** Originating Original (photos or text) if this Recipe came from an Import. */
  originalId: Schema.NullOr(OriginalId).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
  /** Originating Import if this Recipe came from an Import. */
  importId: Schema.NullOr(ImportId).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
  /** Open uncertain/guessed spots from Import that haven't been checked yet. */
  markedSpots: NoneIfAbsent(List(MarkedSpot)),
  /** Set when the owner confirms an imported Draft matches their Original (Publish Check 8). */
  checkedAgainstOriginalAt: Schema.NullOr(Millis).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(null)),
  ),
})
export type Recipe = typeof Recipe.Type

/** A Recipe as a list row. */
export const RecipeSummary = Schema.Struct({
  id: RecipeId,
  ownerId: MemberId,
  title: Schema.String,
  description: Schema.String,
  yield: Schema.NullOr(Yield),
  totalTime: Schema.NullOr(TotalTime),
  tags: Schema.Array(Tag),
  coverPhotoId: Schema.NullOr(PhotoId),
  state: RecipeState,
  visibility: Schema.NullOr(Visibility),
  updatedAt: Millis,
})
export type RecipeSummary = typeof RecipeSummary.Type

/** One page of a Recipe list. Pass `nextCursor` back as `cursor` for the next page. */
export const RecipePage = Schema.Struct({
  recipes: Schema.Array(RecipeSummary),
  nextCursor: Schema.NullOr(Schema.String),
})
export type RecipePage = typeof RecipePage.Type

/** A row of Recently deleted. */
export const DeletedRecipe = Schema.Struct({
  id: RecipeId,
  title: Schema.String,
  state: RecipeState,
  deletedAt: Millis,
  /** When the daily cleanup erases it. */
  purgeAt: Millis,
})
export type DeletedRecipe = typeof DeletedRecipe.Type

/** The owner's Recently deleted list, most recently deleted first. */
export const RecentlyDeleted = Schema.Struct({ recipes: Schema.Array(DeletedRecipe) })
export type RecentlyDeleted = typeof RecentlyDeleted.Type
