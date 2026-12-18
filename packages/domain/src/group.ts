import * as Schema from "effect/Schema"

import { groupLimits } from "./group-limits.ts"
import { MemberId, MemberProfile } from "./member.ts"

export const GroupId = Schema.String.pipe(Schema.brand("GroupId"))
export type GroupId = typeof GroupId.Type

/** Required, trimmed, up to 50 characters, not unique. */
export const GroupName = Schema.Trim.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(groupLimits.name),
)

/** Optional plain text, trimmed, up to 300 characters. */
export const GroupDescription = Schema.Trim.check(Schema.isMaxLength(groupLimits.description))

const Millis = Schema.Int

/**
 * A named set of Members that Recipes can be shared with. Exactly one
 * member is its Group Admin. Anyone holding `inviteToken` may join, until
 * the Group Admin resets it.
 */
export const Group = Schema.Struct({
  id: GroupId,
  name: Schema.String,
  description: Schema.String,
  adminId: MemberId,
  inviteToken: Schema.String,
  createdAt: Millis,
})
export type Group = typeof Group.Type

/** A Member's place in a Group. `joinedAt` decides the longest-standing member. */
export const Membership = Schema.Struct({ memberId: MemberId, joinedAt: Millis })
export type Membership = typeof Membership.Type

/** What a Member chooses when creating a Group. */
export const NewGroup = Schema.Struct({ name: GroupName, description: GroupDescription })
export type NewGroup = typeof NewGroup.Type

/** The Group Admin's changes to the name or description. Omitted fields stay as they are. */
export const GroupChanges = Schema.Struct({
  name: Schema.optionalKey(GroupName),
  description: Schema.optionalKey(GroupDescription),
})
export type GroupChanges = typeof GroupChanges.Type

export const GroupMember = Schema.Struct({ member: MemberProfile, joinedAt: Millis })
export type GroupMember = typeof GroupMember.Type

/** A Group as its members see it: details, invite link and members, longest-standing first. */
export const GroupDetail = Schema.Struct({
  id: GroupId,
  name: Schema.String,
  description: Schema.String,
  adminId: MemberId,
  inviteToken: Schema.String,
  members: Schema.Array(GroupMember),
})
export type GroupDetail = typeof GroupDetail.Type

/** A Group card on the Groups tab. */
export const GroupSummary = Schema.Struct({
  id: GroupId,
  name: Schema.String,
  description: Schema.String,
  adminId: MemberId,
  memberCount: Schema.Int,
  recipeCount: Schema.Int,
})
export type GroupSummary = typeof GroupSummary.Type

/** What the join screen shows to anyone holding the invite link. */
export const GroupInvite = Schema.Struct({
  groupId: GroupId,
  name: Schema.String,
  description: Schema.String,
  admin: MemberProfile,
  memberCount: Schema.Int,
})
export type GroupInvite = typeof GroupInvite.Type

/** The Group doesn't exist or the Member isn't in it. It never says which. */
export class GroupNotAvailable extends Schema.TaggedError<GroupNotAvailable>()(
  "GroupNotAvailable",
  {},
) {}

/** Only the Group Admin may do this. */
export class NotGroupAdmin extends Schema.TaggedError<NotGroupAdmin>()("NotGroupAdmin", {}) {}

/** The named Member isn't in the Group. */
export class NotInGroup extends Schema.TaggedError<NotInGroup>()("NotInGroup", {
  memberId: MemberId,
}) {}

/** The invite link was reset, or never existed. */
export class InviteNotValid extends Schema.TaggedError<InviteNotValid>()("InviteNotValid", {}) {}

/** Deleting a Group needs its name typed exactly. */
export class GroupNameMismatch extends Schema.TaggedError<GroupNameMismatch>()(
  "GroupNameMismatch",
  {},
) {}

/** A Group limit stops this: the Group is full, or the Member is in or runs too many Groups. */
export class GroupLimitReached extends Schema.TaggedError<GroupLimitReached>()(
  "GroupLimitReached",
  { limit: Schema.Literals(["members", "groupsPerMember", "adminOf"]) },
) {}
