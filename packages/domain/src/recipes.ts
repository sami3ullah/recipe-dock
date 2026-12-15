/**
 * Recipe use cases: writing a Draft, saving, publishing and reading. They
 * decide access, Publish Checks and state changes; the RecipeStore only
 * persists. Time comes from the Clock port.
 */
import { Effect, Option } from "effect"
import * as Schema from "effect/Schema"

import { viewMemberProfile } from "./account.ts"
import type { GroupId } from "./group.ts"
import { NotInGroup } from "./group.ts"
import { Original } from "./import.ts"
import { removeOriginalIfUnused } from "./imports.ts"
import type { MemberId } from "./member.ts"
import { MemberProfile } from "./member.ts"
import {
  clearAllRecipeNotifications,
  clearRecipeEngagementNotifications,
  pruneInvisibleRecipeNotifications,
} from "./notifications.ts"
import type { CoverPhotoCopy } from "./photo-limits.ts"
import { coverPhotoKey, eraseCoverPhoto, requireUploaded } from "./photos.ts"
import {
  EngagementStore,
  GroupStore,
  ImportStore,
  MemberStore,
  now,
  PhotoStore,
  RecipeStore,
  TeaserCache,
} from "./ports.ts"
import { directLinks, failingChecks, publishCheckNames, publishChecks } from "./publish-checks.ts"
import type { PhotoId, RecipeContent, Tip } from "./recipe.ts"
import { GroupIds, Recipe, RecipeId, RecipeSummary, Tag, TotalTime, Visibility } from "./recipe.ts"
import { purgeAtOf, purgeDueBefore } from "./recently-deleted.ts"
import {
  linkedRecipeAccess,
  reachesAudienceOf,
  recipeAccess,
  withoutGroups,
} from "./recipe-access.ts"
import { suggestedTags } from "./recipe-tags.ts"
import type { TotalTimeRange } from "./recipe-total-time.ts"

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

/**
 * A Group Recipe the Member isn't in any of the Groups of: "You don't have
 * access to this Recipe".
 */
export class NoAccessToRecipe extends Schema.TaggedError<NoAccessToRecipe>()(
  "NoAccessToRecipe",
  {},
) {}

/**
 * A Recipe that was once Public and is no longer Public: its teaser URL
 * returns HTTP 410 Gone so search engines drop it.
 */
export class RecipeTeaserGone extends Schema.TaggedError<RecipeTeaserGone>()(
  "RecipeTeaserGone",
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

/** A Moderator-hidden Recipe cannot be published as Public until a Moderator restores it. */
export class RecipeHiddenByModerator extends Schema.TaggedError<RecipeHiddenByModerator>()(
  "RecipeHiddenByModerator",
  {},
) {}

/**
 * A Linked Recipe as the viewer of the outer Recipe meets it. The title is
 * only given with full access. A link the viewer would see as a plain
 * Ingredient has no entry.
 */
export const LinkedRecipe = Schema.Struct({
  id: RecipeId,
  access: Schema.Literals(["full", "notShared"]),
  title: Schema.NullOr(Schema.String),
})
export type LinkedRecipe = typeof LinkedRecipe.Type

/** A Recipe as its reader sees it. */
export const RecipeDetail = Schema.Struct({
  /**
   * The Recipe. For everyone but the owner, links that would show as plain
   * Ingredients are removed. The owner keeps them, so that publishing or
   * restoring the Linked Recipe brings the link back.
   */
  recipe: Recipe,
  author: MemberProfile,
  /** One entry per Linked Recipe the viewer sees as a link. */
  linkedRecipes: Schema.Array(LinkedRecipe),
  /**
   * For the owner, the Visibility the publish screen preselects: the
   * Recipe's own if it was published before, else the owner's last-used
   * choice, else Private. Null for everyone else.
   */
  suggestedVisibility: Schema.NullOr(Visibility),
  /** For the owner, the Groups the publish screen preselects, alongside `suggestedVisibility`. */
  suggestedGroupIds: Schema.NullOr(GroupIds),
  /** For the owner only: the Original (photos or text) this Recipe was imported from. */
  original: Schema.NullOr(Original).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
  /** For the owner only: Tags suggested by Import (never applied automatically). */
  suggestedImportTags: Schema.Array(Tag).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
})
export type RecipeDetail = typeof RecipeDetail.Type

const MY_RECIPES_PAGE = 50

/** Reads a Recipe the Member owns, Deleted or not. */
const findOwn = Effect.fn(function* (member: MemberId, id: RecipeId) {
  const store = yield* RecipeStore
  const recipe = yield* store.find(id)
  if (Option.isNone(recipe) || recipe.value.ownerId !== member) {
    return yield* new RecipeNotAvailable()
  }
  return recipe.value
})

/** Reads a Recipe the Member owns, for changing it. A Deleted Recipe must be restored first. */
const ownRecipe = Effect.fn(function* (member: MemberId, id: RecipeId) {
  const recipe = yield* findOwn(member, id)
  if (recipe.deletedAt !== null) return yield* new RecipeNotAvailable()
  return recipe
})

/** Reads a Deleted Recipe the Member owns, from Recently deleted. */
const ownDeletedRecipe = Effect.fn(function* (member: MemberId, id: RecipeId) {
  const recipe = yield* findOwn(member, id)
  if (recipe.deletedAt === null) return yield* new RecipeNotAvailable()
  return recipe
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

const recipeIds = (ids: Iterable<string>) => [...ids].map((id) => RecipeId.make(id))

const withText = (tips: ReadonlyArray<Tip>) => tips.filter(({ text }) => text !== "")

/** What gets stored of what the owner wrote: empty Tips are dropped. */
const tidy = (content: RecipeContent): RecipeContent => ({
  ...content,
  tips: withText(content.tips),
  steps: content.steps.map((step) => ({ ...step, tips: withText(step.tips) })),
})

/**
 * The links of every Recipe reachable from `recipe`, as stored now, whoever
 * owns them: a cycle anywhere would make "How to make" loop for someone.
 */
const linkGraphFrom = Effect.fn(function* (recipe: Pick<Recipe, "id" | "ingredients">) {
  const store = yield* RecipeStore
  const graph = new Map<string, ReadonlyArray<string>>([[recipe.id, directLinks(recipe)]])
  let frontier = directLinks(recipe).filter((id) => !graph.has(id))
  while (frontier.length > 0) {
    const found = yield* store.findMany(recipeIds(frontier))
    for (const id of frontier) graph.set(id, [])
    for (const linked of found) graph.set(linked.id, directLinks(linked))
    frontier = [...new Set(found.flatMap(directLinks))].filter((id) => !graph.has(id))
  }
  return graph
})

/** Passes when `content`, saved as Recipe `id`, passes every Publish Check. */
const requirePassing = Effect.fn(function* (
  id: RecipeId,
  content: RecipeContent,
  meta: {
    readonly importId?: string | null
    readonly checkedAgainstOriginalAt?: number | null
  } = {},
) {
  const recipe = { ...content, id, ...meta }
  const checklist = publishChecks(recipe, yield* linkGraphFrom(recipe))
  if (failingChecks(checklist).length > 0) yield* new PublishChecksFailed({ checklist })
})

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
    groupIds: [],
    version: 1,
    createdAt: time,
    updatedAt: time,
    firstPublishedAt: null,
    firstPublicAt: null,
    lastPublishedAt: null,
    deletedAt: null,
    moderatorHiddenAt: null,
    moderatorHideReason: null,
    originalId: null,
    importId: null,
    markedSpots: [],
    checkedAgainstOriginalAt: null,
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
  resolvedSpotIds: ReadonlyArray<string> = [],
) {
  const recipe = yield* ownRecipe(member, id)
  if (recipe.version !== baseVersion) return yield* new StaleRecipe({ latest: recipe })
  if (recipe.state === "published") {
    yield* requirePassing(id, content, {
      importId: recipe.importId,
      checkedAgainstOriginalAt: recipe.checkedAgainstOriginalAt,
    })
  }
  const { coverPhotoId: before } = recipe
  const after = content.coverPhotoId
  if (after !== null && after !== before) yield* requireUploaded(member, after)
  const time = yield* now
  const resolved = new Set(resolvedSpotIds)
  const nextSpots =
    resolved.size === 0
      ? recipe.markedSpots
      : recipe.markedSpots.filter((spot) => !resolved.has(spot.id))
  const saved = yield* write(recipe, {
    ...recipe,
    ...tidy(content),
    markedSpots: nextSpots,
    version: recipe.version + 1,
    updatedAt: time,
  })
  // A replaced or removed Cover Photo is erased: nothing else uses it.
  if (before !== null && before !== after) yield* eraseCoverPhoto(member, before)
  if (saved.state === "published" && saved.visibility === "public") {
    yield* (yield* TeaserCache).purgeTeaser(id)
  }
  return saved
})

/**
 * Confirms an imported Draft matches its Original (Publish Check 8).
 * Idempotent: returns the Recipe unchanged if already confirmed.
 */
export const confirmRecipeOriginal = Effect.fn("confirmRecipeOriginal")(function* (
  member: MemberId,
  id: RecipeId,
) {
  const recipe = yield* ownRecipe(member, id)
  if (recipe.checkedAgainstOriginalAt !== null) return recipe
  const time = yield* now
  return yield* write(recipe, {
    ...recipe,
    checkedAgainstOriginalAt: time,
    version: recipe.version + 1,
  })
})

/** Marks one uncertain/guessed spot as checked ("Looks right"). */
export const resolveMarkedSpot = Effect.fn("resolveMarkedSpot")(function* (
  member: MemberId,
  id: RecipeId,
  spotId: string,
) {
  const recipe = yield* ownRecipe(member, id)
  const nextSpots = recipe.markedSpots.filter((spot) => spot.id !== spotId)
  if (nextSpots.length === recipe.markedSpots.length) return recipe
  return yield* write(recipe, {
    ...recipe,
    markedSpots: nextSpots,
    version: recipe.version + 1,
  })
})

/**
 * Publishes the owner's Recipe, at `baseVersion`, if it passes every Publish
 * Check, or changes a Published Recipe's Visibility and Groups. Only the
 * owner may, and only to Groups they are in. A Private Recipe is shared to
 * no Groups; the API refuses Group Visibility without one.
 */
export const publishRecipe = Effect.fn("publishRecipe")(function* (
  member: MemberId,
  id: RecipeId,
  baseVersion: number,
  visibility: Visibility,
  groupIds: ReadonlyArray<GroupId> = [],
) {
  const recipe = yield* ownRecipe(member, id)
  if (recipe.version !== baseVersion) return yield* new StaleRecipe({ latest: recipe })
  if (recipe.moderatorHiddenAt !== null && visibility === "public") {
    return yield* new RecipeHiddenByModerator()
  }
  yield* requirePassing(id, recipe, {
    importId: recipe.importId,
    checkedAgainstOriginalAt: recipe.checkedAgainstOriginalAt,
  })
  const shared = visibility === "private" ? [] : [...new Set(groupIds)]
  const mine = new Set((yield* (yield* GroupStore).groupsOf(member)).map((group) => group.id))
  const outside = shared.find((groupId) => !mine.has(groupId))
  if (outside !== undefined) return yield* new NotInGroup({ memberId: member })
  const time = yield* now
  const wasPublic = recipe.state === "published" && recipe.visibility === "public"
  const published = yield* write(recipe, {
    ...recipe,
    state: "published",
    visibility,
    groupIds: shared,
    version: recipe.version + 1,
    updatedAt: time,
    firstPublishedAt: recipe.firstPublishedAt ?? time,
    firstPublicAt: recipe.firstPublicAt ?? (visibility === "public" ? time : null),
    lastPublishedAt: time,
  })
  if (wasPublic) yield* (yield* TeaserCache).purgeTeaser(id)
  yield* pruneInvisibleRecipeNotifications(published)
  return published
})

/**
 * Turns the owner's Published Recipe back into a Draft (an Unpublished
 * Recipe). It keeps its Visibility and Groups, for republishing, and its
 * first-published and first-became-Public times, so republishing never moves
 * it up the Public Feed. Lifecycle changes act on the current version: they
 * never overwrite what the owner wrote, so they need no base version.
 */
export const unpublishRecipe = Effect.fn("unpublishRecipe")(function* (
  member: MemberId,
  id: RecipeId,
) {
  const recipe = yield* ownRecipe(member, id)
  if (recipe.state === "draft") return recipe
  const wasPublic = recipe.visibility === "public"
  const unpublished = yield* write(recipe, {
    ...recipe,
    state: "draft",
    version: recipe.version + 1,
  })
  if (wasPublic) yield* (yield* TeaserCache).purgeTeaser(id)
  yield* clearRecipeEngagementNotifications(id)
  return unpublished
})

/**
 * Deletes the owner's Recipe, Draft or Published: it is hidden everywhere
 * and waits in Recently deleted until it is restored or purged. Its state,
 * Visibility and Groups stay underneath, for restoring.
 */
export const deleteRecipe = Effect.fn("deleteRecipe")(function* (member: MemberId, id: RecipeId) {
  const recipe = yield* findOwn(member, id)
  if (recipe.deletedAt !== null) return recipe
  const time = yield* now
  const wasPublic = recipe.state === "published" && recipe.visibility === "public"
  const deleted = yield* write(recipe, { ...recipe, deletedAt: time, version: recipe.version + 1 })
  if (wasPublic) yield* (yield* TeaserCache).purgeTeaser(id)
  yield* clearAllRecipeNotifications(id)
  return deleted
})

/**
 * Brings the owner's Deleted Recipe back as it was: a Draft stays a Draft,
 * a Published Recipe returns with its Visibility. One that fails a Publish
 * Check now (a Linked Recipe cycle appeared meanwhile) comes back as a Draft.
 * Restoring is not an edit, so its last-updated time stays.
 */
export const restoreRecipe = Effect.fn("restoreRecipe")(function* (member: MemberId, id: RecipeId) {
  const recipe = yield* findOwn(member, id)
  if (recipe.deletedAt === null) return recipe
  const passing = failingChecks(publishChecks(recipe, yield* linkGraphFrom(recipe))).length === 0
  return yield* write(recipe, {
    ...recipe,
    state: recipe.state === "published" && passing ? "published" : "draft",
    deletedAt: null,
    version: recipe.version + 1,
  })
})

/**
 * Erases Recipes with everything attached. Photos go first, so a failure
 * leaves the Recipe in place for the next attempt rather than orphaning them.
 */
const purge = Effect.fn(function* (ids: ReadonlyArray<RecipeId>) {
  const store = yield* RecipeStore
  const photos = yield* PhotoStore
  const recipes = yield* store.findMany(ids)
  yield* Effect.forEach(
    recipes,
    (recipe) =>
      recipe.coverPhotoId === null
        ? Effect.void
        : eraseCoverPhoto(recipe.ownerId, recipe.coverPhotoId),
    { concurrency: 10 },
  )
  const cache = yield* TeaserCache
  yield* Effect.forEach(ids, (id) => photos.deleteRecipePhotos(id), { concurrency: 10 })
  yield* Effect.forEach(ids, (id) => cache.purgeTeaser(id), { concurrency: 10 })
  yield* Effect.forEach(ids, (id) => forgetLinksTo(id))
  yield* store.erase(ids)
  const affectedOriginals = [
    ...new Set(recipes.flatMap((r) => (r.originalId === null ? [] : [r.originalId]))),
  ]
  yield* Effect.forEach(affectedOriginals, (originalId) => removeOriginalIfUnused(originalId))
})

/** Delete forever: erases the owner's Deleted Recipe now instead of after 30 days. */
export const deleteRecipeForever = Effect.fn("deleteRecipeForever")(function* (
  member: MemberId,
  id: RecipeId,
) {
  yield* ownDeletedRecipe(member, id)
  yield* purge([id])
})

/**
 * Erases Recipes deleted 30 or more days ago, up to `limit` of them (a run
 * must stay inside the Worker's per-invocation limits; the rest wait for
 * the next run). Returns how many it erased.
 */
export const purgeExpiredRecipes = Effect.fn("purgeExpiredRecipes")(function* (limit: number) {
  const store = yield* RecipeStore
  const time = yield* now
  const ids = yield* store.listDeletedBefore(purgeDueBefore(time), limit)
  yield* purge(ids)
  return ids.length
})

/** The Groups a Member is in, for `recipeAccess`. */
export const groupIdsOf = Effect.fn(function* (member: MemberId) {
  return (yield* (yield* GroupStore).groupsOf(member)).map((group) => group.id)
})

/** True when `ownerId` is suspended, pending Account Deletion, or gone, hiding their content from everyone else. */
export const isOwnerSuspended = Effect.fn(function* (ownerId: MemberId) {
  return yield* (yield* MemberStore).accountState(ownerId).pipe(
    Effect.map((state) => state.suspendedAt !== null || state.deletionScheduledAt !== null),
    Effect.catchTag("MemberNotFound", () => Effect.succeed(true)),
  )
})

/** A Recipe as `viewer` may see it. */
export const viewRecipe = Effect.fn("viewRecipe")(function* (viewer: MemberId, id: RecipeId) {
  const store = yield* RecipeStore
  const members = yield* MemberStore
  const found = yield* store.find(id)
  if (Option.isNone(found)) return yield* new RecipeNotAvailable()
  const recipe = found.value
  const viewerGroupIds = yield* groupIdsOf(viewer)
  const ownerSuspended = viewer === recipe.ownerId ? false : yield* isOwnerSuspended(recipe.ownerId)
  const access = recipeAccess(viewer, { ...recipe, ownerSuspended }, viewerGroupIds)
  if (access === "notAvailable") return yield* new RecipeNotAvailable()
  if (access === "noAccess") return yield* new NoAccessToRecipe()
  // A Recipe whose owner is gone is not available; Account Deletion refines this later.
  const author = yield* members
    .profile(recipe.ownerId)
    .pipe(Effect.mapError(() => new RecipeNotAvailable()))
  const { linkedRecipes, shown } = yield* linksAsSeenBy(viewer, recipe, viewerGroupIds)
  if (viewer !== recipe.ownerId) {
    return {
      recipe: {
        ...shown,
        originalId: null,
        importId: null,
        markedSpots: [],
        checkedAgainstOriginalAt: null,
      },
      author,
      linkedRecipes,
      suggestedVisibility: null,
      suggestedGroupIds: null,
      original: null,
      suggestedImportTags: [],
    }
  }
  const imports = yield* ImportStore
  const original =
    recipe.originalId === null
      ? null
      : Option.getOrNull(yield* imports.findOriginal(recipe.originalId))
  const ownOriginal = original !== null && original.ownerId === viewer ? original : null
  const imp =
    recipe.importId === null ? null : Option.getOrNull(yield* imports.findImport(recipe.importId))
  const suggestedImportTags = imp !== null && imp.ownerId === viewer ? imp.suggestedTags : []
  const suggested = (recipe.visibility === null
    ? yield* store.lastUsedSharing(viewer)
    : recipe) ?? { visibility: "private", groupIds: [] }
  // Only Groups the owner is still in; a Group choice with none left falls back to Private.
  const { visibility, groupIds } = withoutGroups(
    suggested,
    suggested.groupIds.filter((groupId) => !viewerGroupIds.includes(groupId)),
  )
  const suggestedVisibility =
    recipe.moderatorHiddenAt !== null && visibility === "public"
      ? "private"
      : (visibility ?? "private")
  return {
    recipe: shown,
    author,
    linkedRecipes,
    suggestedVisibility,
    suggestedGroupIds: suggestedVisibility === "private" ? [] : groupIds,
    original: ownOriginal,
    suggestedImportTags,
  }
})

/** The Recipe's Linked Recipes as `viewer` meets them, and the Recipe as shown to `viewer`. */
const linksAsSeenBy = Effect.fn(function* (
  viewer: MemberId,
  recipe: Recipe,
  viewerGroupIds: ReadonlyArray<string>,
) {
  const store = yield* RecipeStore
  const members = yield* MemberStore
  const ids = recipeIds(directLinks(recipe))
  const foundList = yield* store.findMany(ids)
  const suspendedOwners = new Set(
    yield* members.hiddenMemberIds([...new Set(foundList.map(({ ownerId }) => ownerId))]),
  )
  const found = new Map(foundList.map((linked) => [linked.id, linked]))
  const linkedRecipes = ids.flatMap((id): ReadonlyArray<LinkedRecipe> => {
    const linked = found.get(id) ?? null
    const access = linkedRecipeAccess(
      viewer,
      recipe,
      linked === null ? null : { ...linked, ownerSuspended: suspendedOwners.has(linked.ownerId) },
      viewerGroupIds,
    )
    if (access === "plain") return []
    return [{ id, access, title: access === "full" ? (linked?.title ?? null) : null }]
  })
  if (viewer === recipe.ownerId) return { linkedRecipes, shown: recipe }
  const kept = new Set(linkedRecipes.map(({ id }) => id))
  const shown: Recipe = {
    ...recipe,
    ingredients: recipe.ingredients.map((ingredient) =>
      ingredient.linkedRecipeId === null || kept.has(ingredient.linkedRecipeId)
        ? ingredient
        : { ...ingredient, linkedRecipeId: null },
    ),
  }
  return { linkedRecipes, shown }
})

/**
 * Turns every link to Recipe `id` into a plain Ingredient, in every Recipe,
 * for good. Called when `id` is purged. The changed Recipes keep their
 * `updatedAt` (their owners didn't edit them) but move to a new version, so
 * an editor open on the old version gets Load latest / Keep mine.
 */
export const forgetLinksTo = Effect.fn("forgetLinksTo")(function* (id: RecipeId) {
  const store = yield* RecipeStore
  const unlink = (recipe: Recipe): Recipe => ({
    ...recipe,
    version: recipe.version + 1,
    ingredients: recipe.ingredients.map((ingredient) =>
      ingredient.linkedRecipeId === id ? { ...ingredient, linkedRecipeId: null } : ingredient,
    ),
  })
  // A Recipe saved meanwhile is read again, until no Recipe links to `id`.
  let linking = yield* store.findLinkingTo(id)
  while (linking.length > 0) {
    yield* Effect.forEach(linking, (recipe) => store.update(unlink(recipe), recipe.version))
    linking = yield* store.findLinkingTo(id)
  }
})

/**
 * The owner's own Linked Recipes that don't reach everyone who may open
 * the owner's Published Recipe `id`, in Ingredient order, for the skippable
 * "share it too?" prompt after publishing or sharing it. Other Members'
 * Linked Recipes aren't the owner's to share.
 */
export const linksToShare = Effect.fn("linksToShare")(function* (member: MemberId, id: RecipeId) {
  const store = yield* RecipeStore
  const recipe = yield* ownRecipe(member, id)
  if (recipe.state !== "published") return []
  const ids = recipeIds(directLinks(recipe))
  const found = new Map((yield* store.findMany(ids)).map((linked) => [linked.id, linked]))
  return ids.flatMap((linkedId) => {
    const linked = found.get(linkedId)
    // Only Recipes the owner can open (so not Deleted ones) can be shared.
    return linked !== undefined &&
      linked.ownerId === member &&
      recipeAccess(member, linked) === "full" &&
      !reachesAudienceOf(linked, recipe)
      ? [linked]
      : []
  })
})

/**
 * What "Link a recipe" offers: every Recipe the Member may see, including
 * another Member's, narrowed by title.
 */
export const linkableRecipes = Effect.fn("linkableRecipes")(function* (
  member: MemberId,
  query: string,
  cursor: string | null,
) {
  const store = yield* RecipeStore
  return yield* store.listLinkable(member, { query, cursor, limit: MY_RECIPES_PAGE })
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
  if (Option.isNone(found)) return yield* new RecipeNotAvailable()
  const recipe = found.value
  const viewerGroupIds = yield* groupIdsOf(viewer)
  const ownerSuspended = viewer === recipe.ownerId ? false : yield* isOwnerSuspended(recipe.ownerId)
  if (recipeAccess(viewer, { ...recipe, ownerSuspended }, viewerGroupIds) !== "full") {
    return yield* new RecipeNotAvailable()
  }
  if (photo !== recipe.coverPhotoId && viewer !== recipe.ownerId) {
    return yield* new RecipeNotAvailable()
  }
  const file = yield* photos.read(coverPhotoKey(recipe.ownerId, photo, copy))
  if (Option.isNone(file)) return yield* new RecipeNotAvailable()
  return file.value
})

/** One copy of a Public Recipe's Cover Photo, for logged-out teaser visitors. */
export const publicCoverPhotoFile = Effect.fn("publicCoverPhotoFile")(function* (
  id: RecipeId,
  photo: PhotoId,
  copy: CoverPhotoCopy,
) {
  const store = yield* RecipeStore
  const photos = yield* PhotoStore
  const found = yield* store.find(id)
  if (Option.isNone(found)) return yield* new RecipeNotAvailable()
  const recipe = found.value
  const ownerSuspended = yield* isOwnerSuspended(recipe.ownerId)
  if (
    recipeAccess(null, { ...recipe, ownerSuspended }) !== "teaser" ||
    photo !== recipe.coverPhotoId
  ) {
    return yield* new RecipeNotAvailable()
  }
  const file = yield* photos.read(coverPhotoKey(recipe.ownerId, photo, copy))
  if (Option.isNone(file)) return yield* new RecipeNotAvailable()
  return file.value
})

/** A Recipe in the Public Feed, with its author and when it first became Public. */
export const PublicFeedRecipe = Schema.Struct({
  recipe: RecipeSummary,
  author: MemberProfile,
  firstPublicAt: Schema.Int,
})
export type PublicFeedRecipe = typeof PublicFeedRecipe.Type

/** One page of the Public Feed. Pass `nextCursor` back as `cursor` for the next page. */
export const PublicFeedPage = Schema.Struct({
  recipes: Schema.Array(PublicFeedRecipe),
  nextCursor: Schema.NullOr(Schema.String),
})
export type PublicFeedPage = typeof PublicFeedPage.Type

/** My Recipes: the Member's own Recipes, Drafts included, most recently edited first. */
export const myRecipes = Effect.fn("myRecipes")(function* (
  member: MemberId,
  cursor: string | null,
  totalTime: TotalTimeRange | null = null,
) {
  const store = yield* RecipeStore
  return yield* store.listOwnedBy(member, { cursor, limit: MY_RECIPES_PAGE, totalTime })
})

/**
 * A Member Profile's Recipes: Published, non-Deleted, non-Moderator-hidden
 * Recipes owned by `ownerId` that `viewer` may see (own, shared Groups, or
 * Public), most recently edited first. Fails with `MemberNotFound` if the
 * owner does not exist, is suspended, or is pending Account Deletion.
 */
export const memberRecipes = Effect.fn("memberRecipes")(function* (
  viewer: MemberId,
  ownerId: MemberId,
  cursor: string | null,
  totalTime: TotalTimeRange | null = null,
) {
  yield* viewMemberProfile(ownerId)
  const store = yield* RecipeStore
  return yield* store.listVisibleByOwner(ownerId, viewer, {
    cursor,
    limit: MY_RECIPES_PAGE,
    totalTime,
  })
})

/** The Public Feed: every Published Public Recipe, newest to become Public first. */
export const publicFeed = Effect.fn("publicFeed")(function* (
  cursor: string | null,
  totalTime: TotalTimeRange | null = null,
) {
  const store = yield* RecipeStore
  const page = yield* store.listPublic({ cursor, limit: MY_RECIPES_PAGE, totalTime })
  const authors = yield* (yield* MemberStore).profiles([
    ...new Set(page.entries.map(({ recipe }) => recipe.ownerId)),
  ])
  const byId = new Map(authors.map((author) => [author.id, author]))
  return {
    recipes: page.entries.flatMap(({ recipe, firstPublicAt }) => {
      const author = byId.get(recipe.ownerId)
      return author === undefined ? [] : [{ recipe, author, firstPublicAt }]
    }),
    nextCursor: page.nextCursor,
  } satisfies PublicFeedPage
})

/**
 * The logged-out teaser for a Public Recipe. Strictly limited to teaser
 * fields: never Ingredients, Steps, Tips, Comments or the Original.
 */
export const RecipeTeaser = Schema.Struct({
  id: RecipeId,
  title: Schema.String,
  description: Schema.String,
  totalTime: Schema.NullOr(TotalTime),
  tags: Schema.Array(Schema.String),
  coverPhotoUrl: Schema.NullOr(Schema.String),
  author: Schema.Struct({
    displayName: Schema.String,
    country: Schema.NullOr(Schema.String),
  }),
  likeCount: Schema.Int,
  commentCount: Schema.Int,
  firstPublicAt: Schema.Int,
  updatedAt: Schema.Int,
})
export type RecipeTeaser = typeof RecipeTeaser.Type

/**
 * Reads the logged-out teaser for a Recipe through `recipeAccess`.
 * - Published & Public -> `RecipeTeaser`
 * - Was once Public (`firstPublicAt !== null`), now not Public -> `RecipeTeaserGone` (HTTP 410)
 * - Never Public or missing -> `RecipeNotAvailable` (redirect to sign-in)
 */
export const viewTeaser = Effect.fn("viewTeaser")(function* (id: RecipeId) {
  const store = yield* RecipeStore
  const members = yield* MemberStore
  const engagement = yield* EngagementStore
  const found = yield* store.find(id)
  if (Option.isNone(found)) return yield* new RecipeNotAvailable()
  const recipe = found.value
  const ownerSuspended = yield* isOwnerSuspended(recipe.ownerId)
  if (recipeAccess(null, { ...recipe, ownerSuspended }) !== "teaser") {
    return recipe.firstPublicAt !== null
      ? yield* new RecipeTeaserGone()
      : yield* new RecipeNotAvailable()
  }
  const author = yield* members
    .profile(recipe.ownerId)
    .pipe(Effect.mapError(() => new RecipeTeaserGone()))
  const { likeCount, commentCount } = yield* engagement.counts(id)
  return {
    id: recipe.id,
    title: recipe.title,
    description: recipe.description,
    totalTime: recipe.totalTime,
    tags: recipe.tags,
    coverPhotoUrl:
      recipe.coverPhotoId === null
        ? null
        : `/api/public/recipes/${encodeURIComponent(recipe.id)}/cover/${encodeURIComponent(recipe.coverPhotoId)}/large`,
    author: { displayName: author.displayName, country: author.country },
    likeCount,
    commentCount,
    firstPublicAt: recipe.firstPublicAt ?? recipe.updatedAt,
    updatedAt: recipe.updatedAt,
  } satisfies RecipeTeaser
})

/** Every Published Public Recipe for `/sitemap.xml`. */
export const publicSitemap = Effect.fn("publicSitemap")(function* () {
  return yield* (yield* RecipeStore).listPublicSitemap()
})

/** Recently deleted: the Member's Deleted Recipes, most recently deleted first, with their purge dates. */
export const recentlyDeleted = Effect.fn("recentlyDeleted")(function* (member: MemberId) {
  const store = yield* RecipeStore
  const recipes = yield* store.listDeletedBy(member)
  return {
    recipes: recipes.map(({ id, title, state, deletedAt }) => ({
      id,
      title,
      state,
      deletedAt,
      purgeAt: purgeAtOf(deletedAt),
    })),
  }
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
