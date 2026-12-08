import * as Schema from "effect/Schema"

import { GroupId } from "./group.ts"
import { groupLimits } from "./group-limits.ts"
import { MemberId } from "./member.ts"
import { sharingProblem } from "./recipe-access.ts"
import { storageLimits, yieldLimits } from "./recipe-limits.ts"
import { totalTimeMinutes } from "./recipe-total-time.ts"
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

export const Step = Schema.Struct({
  id: PartId,
  text: Text,
  ingredients: List(StepIngredient),
})
export type Step = typeof Step.Type

/** Everything the owner writes. A Draft may break any Publish Check. */
export const RecipeContent = Schema.Struct({
  title: Text,
  description: Text,
  yield: Schema.NullOr(Yield),
  totalTime: Schema.NullOr(TotalTime),
  ingredientSections: List(IngredientSection),
  ingredients: List(Ingredient),
  steps: List(Step),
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
