/**
 * Group use cases: creating and joining Groups, the Group Admin's powers,
 * leaving, and what a Group Page lists. They decide every Group rule; the
 * GroupStore and RecipeStore only persist. Time comes from the Clock port.
 */
import { Effect, Option } from "effect"
import * as Schema from "effect/Schema"

import type { Group, GroupChanges, GroupId, Membership, NewGroup } from "./group.ts"
import {
  GroupId as GroupIdSchema,
  GroupLimitReached,
  GroupNameMismatch,
  GroupNotAvailable,
  InviteNotValid,
  NotGroupAdmin,
  NotInGroup,
} from "./group.ts"
import { groupLimits } from "./group-limits.ts"
import type { MemberId } from "./member.ts"
import { MemberProfile } from "./member.ts"
import {
  clearLiveGroupNotifications,
  notifyGroupAdmin,
  notifyGroupDeleted,
  notifyGroupJoined,
  notifyGroupRecipeRemoved,
  notifyGroupRemoved,
  pruneInvisibleNotificationsForMember,
  pruneInvisibleRecipeNotifications,
} from "./notifications.ts"
import { GroupStore, MemberStore, now, RecipeStore } from "./ports.ts"
import type { Recipe, RecipeId } from "./recipe.ts"
import { RecipeSummary } from "./recipe.ts"
import { withoutGroups } from "./recipe-access.ts"
import type { TotalTimeRange } from "./recipe-total-time.ts"

const GROUP_PAGE = 50

/** A Recipe on a Group Page, with who wrote it and when it was shared there. */
export const SharedRecipe = Schema.Struct({
  recipe: RecipeSummary,
  author: MemberProfile,
  sharedAt: Schema.Int,
})
export type SharedRecipe = typeof SharedRecipe.Type

/** One page of a Group Page. Pass `nextCursor` back as `cursor` for the next page. */
export const SharedRecipePage = Schema.Struct({
  recipes: Schema.Array(SharedRecipe),
  nextCursor: Schema.NullOr(Schema.String),
})
export type SharedRecipePage = typeof SharedRecipePage.Type

/** An unguessable invite token for the invite link: 144 random bits, URL-safe. */
const newInviteToken = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))))
    .replaceAll("+", "-")
    .replaceAll("/", "_")

/** A Group the Member is in, with its members. */
const memberGroup = Effect.fn(function* (member: MemberId, id: GroupId) {
  const groups = yield* GroupStore
  const group = yield* groups.find(id)
  if (Option.isNone(group)) return yield* new GroupNotAvailable()
  const members = yield* groups.members(id)
  if (!members.some(({ memberId }) => memberId === member)) return yield* new GroupNotAvailable()
  return { group: group.value, members }
})

/** A Group the Member is Group Admin of, with its members. */
const adminGroup = Effect.fn(function* (member: MemberId, id: GroupId) {
  const found = yield* memberGroup(member, id)
  if (found.group.adminId !== member) return yield* new NotGroupAdmin()
  return found
})

/** The Group as its members see it. Hidden Members (suspended or pending deletion) stay out of sight. */
const detailOf = Effect.fn(function* (group: Group, members: ReadonlyArray<Membership>) {
  const memberStore = yield* MemberStore
  const memberIds = members.map(({ memberId }) => memberId)
  const [profiles, hidden] = yield* Effect.all([
    memberStore.profiles(memberIds),
    memberStore.hiddenMemberIds(memberIds),
  ])
  const hiddenSet = new Set(hidden)
  const byId = new Map(profiles.map((profile) => [profile.id, profile]))
  return {
    id: group.id,
    name: group.name,
    description: group.description,
    adminId: group.adminId,
    inviteToken: group.inviteToken,
    members: members.flatMap(({ memberId, joinedAt }) => {
      if (hiddenSet.has(memberId)) return []
      const member = byId.get(memberId)
      return member === undefined ? [] : [{ member, joinedAt }]
    }),
  }
})

const currentDetail = Effect.fn(function* (id: GroupId) {
  const groups = yield* GroupStore
  const group = yield* groups.find(id)
  if (Option.isNone(group)) return yield* new GroupNotAvailable()
  return yield* detailOf(group.value, yield* groups.members(id))
})

/** Takes a Recipe out of a Group and returns the updated Recipe (or null if unchanged). */
const takeOut = (
  recipe: Recipe,
  groupId: GroupId,
): Effect.Effect<Recipe | null, never, RecipeStore> =>
  Effect.gen(function* () {
    if (!recipe.groupIds.includes(groupId)) return null
    const store = yield* RecipeStore
    const next: Recipe = {
      ...recipe,
      ...withoutGroups(recipe, [groupId]),
      version: recipe.version + 1,
    }
    if ((yield* store.update(next, recipe.version)) === "written") return next
    const latest = yield* store.find(recipe.id)
    return Option.isSome(latest) ? yield* takeOut(latest.value, groupId) : null
  })

/** Takes every Recipe out of the Group, or only `ownerId`'s, returning the updated Recipes. */
const takeOutAll = Effect.fn(function* (groupId: GroupId, ownerId: MemberId | null) {
  const recipes = yield* (yield* RecipeStore).sharedTo(groupId, ownerId)
  const updated = yield* Effect.forEach(recipes, (recipe) => takeOut(recipe, groupId))
  return updated.filter((recipe): recipe is Recipe => recipe !== null)
})

/** Deletes a Group, first taking every Recipe out of it and cleaning up Notifications. */
const removeGroup = Effect.fn(function* (id: GroupId) {
  const updated = yield* takeOutAll(id, null)
  yield* clearLiveGroupNotifications(id)
  yield* (yield* GroupStore).delete(id)
  yield* Effect.forEach(updated, (recipe) => pruneInvisibleRecipeNotifications(recipe), {
    discard: true,
  })
})

/** Creates a Group. Its creator is its Group Admin and first member. */
export const createGroup = Effect.fn("createGroup")(function* (
  member: MemberId,
  details: NewGroup,
) {
  const groups = yield* GroupStore
  if ((yield* groups.groupsOf(member)).length >= groupLimits.groupsPerMember) {
    return yield* new GroupLimitReached({ limit: "groupsPerMember" })
  }
  if ((yield* groups.adminCount(member)) >= groupLimits.adminOf) {
    return yield* new GroupLimitReached({ limit: "adminOf" })
  }
  const time = yield* now
  const group: Group = {
    id: GroupIdSchema.make(crypto.randomUUID()),
    name: details.name,
    description: details.description,
    adminId: member,
    inviteToken: newInviteToken(),
    createdAt: time,
  }
  const admin = { memberId: member, joinedAt: time }
  yield* groups.insert(group, admin)
  return yield* detailOf(group, [admin])
})

/** The Groups tab: the Groups the Member is in. */
export const myGroups = Effect.fn("myGroups")(function* (member: MemberId) {
  return yield* (yield* GroupStore).groupsOf(member)
})

/** A Group's details, invite link and members, for its members only. */
export const viewGroup = Effect.fn("viewGroup")(function* (member: MemberId, id: GroupId) {
  const { group, members } = yield* memberGroup(member, id)
  return yield* detailOf(group, members)
})

/** A Group Page: every Published Recipe shared to the Group, newest shared first. */
export const groupRecipes = Effect.fn("groupRecipes")(function* (
  member: MemberId,
  id: GroupId,
  cursor: string | null,
  totalTime: TotalTimeRange | null = null,
) {
  yield* memberGroup(member, id)
  const page = yield* (yield* RecipeStore).listSharedTo(id, {
    cursor,
    limit: GROUP_PAGE,
    totalTime,
  })
  const authors = yield* (yield* MemberStore).profiles([
    ...new Set(page.entries.map(({ recipe }) => recipe.ownerId)),
  ])
  const byId = new Map(authors.map((author) => [author.id, author]))
  return {
    recipes: page.entries.flatMap(({ recipe, sharedAt }) => {
      const author = byId.get(recipe.ownerId)
      return author === undefined ? [] : [{ recipe, author, sharedAt }]
    }),
    nextCursor: page.nextCursor,
  }
})

/** What the invite link's join screen shows: name, description, Group Admin and member count. */
export const viewInvite = Effect.fn("viewInvite")(function* (inviteToken: string) {
  const groups = yield* GroupStore
  const found = yield* groups.findByInvite(inviteToken)
  if (Option.isNone(found)) return yield* new InviteNotValid()
  const group = found.value
  const [admin] = yield* (yield* MemberStore).profiles([group.adminId])
  if (admin === undefined) return yield* new InviteNotValid()
  return {
    groupId: group.id,
    name: group.name,
    description: group.description,
    admin,
    memberCount: (yield* groups.members(group.id)).length,
  }
})

/** Joins a Group through its invite link. Joining again changes nothing. */
export const joinGroup = Effect.fn("joinGroup")(function* (member: MemberId, inviteToken: string) {
  const groups = yield* GroupStore
  const found = yield* groups.findByInvite(inviteToken)
  if (Option.isNone(found)) return yield* new InviteNotValid()
  const joinedAt = yield* now
  const outcome = yield* groups.addMember(
    found.value.id,
    { memberId: member, joinedAt },
    { members: groupLimits.members, groupsPerMember: groupLimits.groupsPerMember },
  )
  if (outcome === "members" || outcome === "groupsPerMember") {
    return yield* new GroupLimitReached({ limit: outcome })
  }
  if (outcome === "added") {
    yield* notifyGroupJoined(found.value, member, joinedAt)
  }
  // A Group deleted in the meantime: the link no longer leads anywhere.
  return yield* currentDetail(found.value.id).pipe(
    Effect.catchTag("GroupNotAvailable", () => Effect.fail(new InviteNotValid())),
  )
})

/** The Group Admin renames the Group or edits its description. */
export const updateGroup = Effect.fn("updateGroup")(function* (
  member: MemberId,
  id: GroupId,
  changes: GroupChanges,
) {
  const { group, members } = yield* adminGroup(member, id)
  const next = { ...group, ...changes }
  yield* (yield* GroupStore).update(next)
  return yield* detailOf(next, members)
})

/** The Group Admin resets the invite link; the old one stops working at once. */
export const resetInvite = Effect.fn("resetInvite")(function* (member: MemberId, id: GroupId) {
  const { group, members } = yield* adminGroup(member, id)
  const next = { ...group, inviteToken: newInviteToken() }
  yield* (yield* GroupStore).update(next)
  return yield* detailOf(next, members)
})

/** The Group Admin hands the role to another member and becomes a plain member. Always allowed. */
export const makeAdmin = Effect.fn("makeAdmin")(function* (
  member: MemberId,
  id: GroupId,
  newAdmin: MemberId,
) {
  const { group, members } = yield* adminGroup(member, id)
  if (!members.some(({ memberId }) => memberId === newAdmin)) {
    return yield* new NotInGroup({ memberId: newAdmin })
  }
  const next = { ...group, adminId: newAdmin }
  yield* (yield* GroupStore).update(next)
  yield* notifyGroupAdmin(next, newAdmin, member)
  return yield* detailOf(next, members)
})

/**
 * Leaves a Group, taking the Member's Recipes out of it. A leaving Group
 * Admin hands the role to the longest-standing member; the last member
 * leaving deletes the Group.
 */
export const leaveGroup = Effect.fn("leaveGroup")(function* (member: MemberId, id: GroupId) {
  const { group, members } = yield* memberGroup(member, id)
  const groups = yield* GroupStore
  // Members come longest-standing first.
  const longestStanding = members.find(({ memberId }) => memberId !== member)
  if (longestStanding === undefined) {
    yield* removeGroup(id)
    return
  }
  const updated = yield* takeOutAll(id, member)
  yield* groups.removeMember(id, member)
  yield* clearLiveGroupNotifications(id, member)
  yield* pruneInvisibleNotificationsForMember(member)
  yield* Effect.forEach(updated, (recipe) => pruneInvisibleRecipeNotifications(recipe), {
    discard: true,
  })
  if (group.adminId === member) {
    const next = { ...group, adminId: longestStanding.memberId }
    yield* groups.update(next)
    yield* notifyGroupAdmin(next, longestStanding.memberId, member)
  }
})

/**
 * The Group Admin removes a member, taking their Recipes out of the Group,
 * and resets the invite link if asked. Removing yourself is leaving.
 */
export const removeMember = Effect.fn("removeMember")(function* (
  member: MemberId,
  id: GroupId,
  removed: MemberId,
  options: { readonly resetInvite: boolean },
) {
  if (removed === member) {
    yield* leaveGroup(member, id)
    return
  }
  const { group, members } = yield* adminGroup(member, id)
  const groups = yield* GroupStore
  if (members.some(({ memberId }) => memberId === removed)) {
    const updated = yield* takeOutAll(id, removed)
    yield* groups.removeMember(id, removed)
    yield* clearLiveGroupNotifications(id, removed)
    yield* pruneInvisibleNotificationsForMember(removed)
    yield* Effect.forEach(updated, (recipe) => pruneInvisibleRecipeNotifications(recipe), {
      discard: true,
    })
    yield* notifyGroupRemoved(group, removed, member)
  }
  if (options.resetInvite) yield* groups.update({ ...group, inviteToken: newInviteToken() })
})

/** The Group Admin takes any Recipe out of the Group. */
export const removeGroupRecipe = Effect.fn("removeGroupRecipe")(function* (
  member: MemberId,
  id: GroupId,
  recipeId: RecipeId,
) {
  const { group } = yield* adminGroup(member, id)
  const recipe = yield* (yield* RecipeStore).find(recipeId)
  if (Option.isSome(recipe)) {
    const updated = yield* takeOut(recipe.value, id)
    if (updated !== null) {
      yield* pruneInvisibleRecipeNotifications(updated)
      yield* notifyGroupRecipeRemoved(group, updated, member)
    }
  }
})

/** The Group Admin deletes the Group, confirmed by typing its name. */
export const deleteGroup = Effect.fn("deleteGroup")(function* (
  member: MemberId,
  id: GroupId,
  typedName: string,
) {
  const { group, members } = yield* adminGroup(member, id)
  if (typedName.trim() !== group.name) return yield* new GroupNameMismatch()
  yield* removeGroup(id)
  return yield* notifyGroupDeleted(
    group,
    members.map(({ memberId }) => memberId),
    member,
  )
})
