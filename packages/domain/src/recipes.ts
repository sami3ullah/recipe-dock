/**
 * Recipe use cases: writing a Draft, saving, publishing and reading. They
 * decide access, Publish Checks and state changes; the RecipeStore only
 * persists. Time comes from the Clock port.
 */
import { Effect, Option } from "effect"
import * as Schema from "effect/Schema"

import type { MemberId } from "./member.ts"
import { MemberProfile } from "./member.ts"
import { coverPhotoKey, eraseCoverPhoto, requireUploaded } from "./photos.ts"
import type { CoverPhotoCopy } from "./photo-limits.ts"
import { MemberStore, now, PhotoStore, RecipeStore } from "./ports.ts"
import { failingChecks, publishCheckNames, publishChecks } from "./publish-checks.ts"
import type { RecipeContent, Tip } from "./recipe.ts"
import { type PhotoId, Recipe, RecipeId, Tag, Visibility } from "./recipe.ts"
import { recipeAccess } from "./recipe-access.ts"
import { suggestedTags } from "./recipe-tags.ts"

export const PublishCheckResult = Schema.Struct({
  check: Schema.Literals(publishCheckNames),
  passed: Schema.Boolean,
})

/** Every Publish Check with its result, in order. */
export const Checklist = Schema.Array(PublishCheckResult)

/**
 * The one answer for a Recipe the Member may not see or change, whether it
 * is someone's Draft, Private, or doesn't exist. It never says which.
 */
export class RecipeNotAvailable extends Schema.TaggedError<RecipeNotAvailable>()(
  "RecipeNotAvailable",
  {},
) {}

/** The Recipe changed since the version this write was based on. Carries the latest. */
export class StaleRecipe extends Schema.TaggedError<StaleRecipe>()("StaleRecipe", {
  latest: Recipe,
}) {}

/** The Recipe fails Publish Checks, so it can't be published, or a Published Recipe can't take this edit. */
export class PublishChecksFailed extends Schema.TaggedError<PublishChecksFailed>()(
  "PublishChecksFailed",
  { checklist: Checklist },
) {}

/** A Recipe as its reader sees it. */
export const RecipeDetail = Schema.Struct({
  recipe: Recipe,
  author: MemberProfile,
  /**
   * For the owner, the Visibility the publish screen preselects: the
   * Recipe's own if it was published before, else the owner's last-used
   * choice, else Private. Null for everyone else.
   */
  suggestedVisibility: Schema.NullOr(Visibility),
})
export type RecipeDetail = typeof RecipeDetail.Type

const MY_RECIPES_PAGE = 50

/** Reads a Recipe the Member owns, for changing it. */
const ownRecipe = Effect.fn(function* (member: MemberId, id: RecipeId) {
  const store = yield* RecipeStore
  const recipe = yield* store.find(id)
  if (Option.isNone(recipe) || recipe.value.ownerId !== member) {
    return yield* new RecipeNotAvailable()
  }
  return recipe.value
})

/** Writes `next` over `base`, or fails with the latest when another write got there first. */
const write = Effect.fn(function* (base: Recipe, next: Recipe) {
  const store = yield* RecipeStore
  if ((yield* store.update(next, base.version)) === "written") return next
  const latest = yield* store.find(base.id)
  return yield* Option.isSome(latest)
    ? Effect.fail(new StaleRecipe({ latest: latest.value }))
    : Effect.fail(new RecipeNotAvailable())
})

const withText = (tips: ReadonlyArray<Tip>) => tips.filter(({ text }) => text !== "")

/** What gets stored of what the owner wrote: empty Tips are dropped. */
const tidy = (content: RecipeContent): RecipeContent => ({
  ...content,
  tips: withText(content.tips),
  steps: content.steps.map((step) => ({ ...step, tips: withText(step.tips) })),
})

const requirePassing = (content: RecipeContent) => {
  const checklist = publishChecks(content)
  return failingChecks(checklist).length === 0
    ? Effect.void
    : Effect.fail(new PublishChecksFailed({ checklist }))
}

/** Starts a Draft. A Draft may break any Publish Check. */
export const createDraft = Effect.fn("createDraft")(function* (
  owner: MemberId,
  content: RecipeContent,
) {
  const store = yield* RecipeStore
  if (content.coverPhotoId !== null) yield* requireUploaded(owner, content.coverPhotoId)
  const time = yield* now
  const recipe: Recipe = {
    ...tidy(content),
    id: RecipeId.make(crypto.randomUUID()),
    ownerId: owner,
    state: "draft",
    visibility: null,
    version: 1,
    createdAt: time,
    updatedAt: time,
    firstPublishedAt: null,
    firstPublicAt: null,
    lastPublishedAt: null,
  }
  yield* store.insert(recipe)
  return recipe
})

/**
 * Saves the owner's edit, based on `baseVersion`. A Draft takes any edit. A
 * Published Recipe takes only an edit that passes every Publish Check, and
 * otherwise stays exactly as it was.
 */
export const saveRecipe = Effect.fn("saveRecipe")(function* (
  member: MemberId,
  id: RecipeId,
  baseVersion: number,
  content: RecipeContent,
) {
  const recipe = yield* ownRecipe(member, id)
  if (recipe.version !== baseVersion) return yield* new StaleRecipe({ latest: recipe })
  if (recipe.state === "published") yield* requirePassing(content)
  const { coverPhotoId: before } = recipe
  const after = content.coverPhotoId
  if (after !== null && after !== before) yield* requireUploaded(member, after)
  const time = yield* now
  const saved = yield* write(recipe, {
    ...recipe,
    ...tidy(content),
    version: recipe.version + 1,
    updatedAt: time,
  })
  // A replaced or removed Cover Photo is erased: nothing else uses it.
  if (before !== null && before !== after) yield* eraseCoverPhoto(member, before)
  return saved
})

/** Publishes the owner's Recipe, at `baseVersion`, if it passes every Publish Check. */
export const publishRecipe = Effect.fn("publishRecipe")(function* (
  member: MemberId,
  id: RecipeId,
  baseVersion: number,
  visibility: Visibility,
) {
  const recipe = yield* ownRecipe(member, id)
  if (recipe.version !== baseVersion) return yield* new StaleRecipe({ latest: recipe })
  yield* requirePassing(recipe)
  const time = yield* now
  return yield* write(recipe, {
    ...recipe,
    state: "published",
    visibility,
    version: recipe.version + 1,
    updatedAt: time,
    firstPublishedAt: recipe.firstPublishedAt ?? time,
    firstPublicAt: recipe.firstPublicAt ?? (visibility === "public" ? time : null),
    lastPublishedAt: time,
  })
})

/** A Recipe as `viewer` may see it. */
export const viewRecipe = Effect.fn("viewRecipe")(function* (viewer: MemberId, id: RecipeId) {
  const store = yield* RecipeStore
  const members = yield* MemberStore
  const found = yield* store.find(id)
  if (Option.isNone(found) || recipeAccess(viewer, found.value) === "notAvailable") {
    return yield* new RecipeNotAvailable()
  }
  const recipe = found.value
  // A Recipe whose owner is gone is not available; Account Deletion refines this later.
  const author = yield* members
    .profile(recipe.ownerId)
    .pipe(Effect.mapError(() => new RecipeNotAvailable()))
  const suggestedVisibility =
    viewer === recipe.ownerId
      ? (recipe.visibility ?? (yield* store.lastUsedVisibility(viewer)) ?? "private")
      : null
  return { recipe, author, suggestedVisibility }
})

/**
 * One copy of a Recipe's Cover Photo, for whoever may see the Recipe. Its
 * owner may also see a photo they uploaded for it but haven't saved yet.
 */
export const coverPhotoFile = Effect.fn("coverPhotoFile")(function* (
  viewer: MemberId,
  id: RecipeId,
  photo: PhotoId,
  copy: CoverPhotoCopy,
) {
  const store = yield* RecipeStore
  const photos = yield* PhotoStore
  const found = yield* store.find(id)
  if (Option.isNone(found) || recipeAccess(viewer, found.value) === "notAvailable") {
    return yield* new RecipeNotAvailable()
  }
  const recipe = found.value
  if (photo !== recipe.coverPhotoId && viewer !== recipe.ownerId) {
    return yield* new RecipeNotAvailable()
  }
  const file = yield* photos.read(coverPhotoKey(recipe.ownerId, photo, copy))
  if (Option.isNone(file)) return yield* new RecipeNotAvailable()
  return file.value
})

/** My Recipes: the Member's own Recipes, Drafts included, most recently edited first. */
export const myRecipes = Effect.fn("myRecipes")(function* (
  member: MemberId,
  cursor: string | null,
) {
  const store = yield* RecipeStore
  return yield* store.listOwnedBy(member, { cursor, limit: MY_RECIPES_PAGE })
})

/**
 * The Tags the editor offers: the short suggested list for everyone, plus
 * the Tags this Member wrote on their own Recipes. A Member's own Tags are
 * never suggested to anyone else.
 */
export const TagSuggestions = Schema.Struct({
  suggested: Schema.Array(Tag),
  yours: Schema.Array(Tag),
})
export type TagSuggestions = typeof TagSuggestions.Type

const suggested: ReadonlySet<string> = new Set(suggestedTags)

export const tagSuggestions = Effect.fn("tagSuggestions")(function* (member: MemberId) {
  const store = yield* RecipeStore
  const used = yield* store.tagsUsedBy(member)
  return {
    suggested: [...suggestedTags],
    yours: used.filter((tag) => !suggested.has(tag)),
  } satisfies TagSuggestions
})
