import type { Effect, Option } from "effect"
import { Clock, Context } from "effect"

import type {
  MemberId,
  MemberNotFound,
  MemberProfile,
  NotSignedIn,
  ProfileChanges,
} from "./member.ts"
import type { Group, GroupId, GroupSummary, Membership } from "./group.ts"
import type { GroupLimit } from "./group-limits.ts"
import type { Recipe, RecipeId, RecipePage, RecipeSummary, Sharing } from "./recipe.ts"

/**
 * Who is making this request. Implemented by packages/server with Better Auth
 * (sessions in D1, checked on every request). Tests swap in a fake.
 */
export class AuthSession extends Context.Service<
  AuthSession,
  {
    readonly currentMemberId: (request: Request) => Effect.Effect<MemberId, NotSignedIn>
  }
>()("recipe-dock/AuthSession") {}

/** Reads and writes Members. Implemented with Drizzle on D1. */
export class MemberStore extends Context.Service<
  MemberStore,
  {
    readonly profile: (id: MemberId) => Effect.Effect<MemberProfile, MemberNotFound>
    /** The profiles of those of `ids` who still exist, in no particular order. */
    readonly profiles: (ids: ReadonlyArray<MemberId>) => Effect.Effect<ReadonlyArray<MemberProfile>>
    /** Applies a Member's own changes. A display name set here outlives every Google sign-in. */
    readonly updateProfile: (
      id: MemberId,
      changes: ProfileChanges,
    ) => Effect.Effect<MemberProfile, MemberNotFound>
  }
>()("recipe-dock/MemberStore") {}

/**
 * Reads and writes Recipes. Implemented with Drizzle on D1. It stores what
 * it is given: access, Publish Checks and state changes are decided by the
 * use cases in `recipes.ts`, never here.
 */
export class RecipeStore extends Context.Service<
  RecipeStore,
  {
    readonly insert: (recipe: Recipe) => Effect.Effect<void>
    readonly find: (id: RecipeId) => Effect.Effect<Option.Option<Recipe>>
    /**
     * Replaces the stored Recipe only if it is still at `baseVersion`, so two
     * devices can never silently overwrite each other.
     */
    readonly update: (recipe: Recipe, baseVersion: number) => Effect.Effect<"written" | "stale">
    /** The owner's Recipes, most recently edited first. */
    readonly listOwnedBy: (
      ownerId: MemberId,
      page: { readonly cursor: string | null; readonly limit: number },
    ) => Effect.Effect<RecipePage>
    /** The Visibility and Groups of the owner's most recently published Recipe, if any. */
    readonly lastUsedSharing: (ownerId: MemberId) => Effect.Effect<Sharing | null>
    /**
     * A Group Page: the Published Recipes shared to the Group, newest shared
     * first. A Recipe keeps its `sharedAt` for as long as it stays in the Group.
     */
    readonly listSharedTo: (
      groupId: GroupId,
      page: { readonly cursor: string | null; readonly limit: number },
    ) => Effect.Effect<{
      readonly entries: ReadonlyArray<{ readonly recipe: RecipeSummary; readonly sharedAt: number }>
      readonly nextCursor: string | null
    }>
    /** Every Recipe shared to the Group, Drafts included, optionally only `ownerId`'s. */
    readonly sharedTo: (
      groupId: GroupId,
      ownerId: MemberId | null,
    ) => Effect.Effect<ReadonlyArray<Recipe>>
  }
>()("recipe-dock/RecipeStore") {}

/**
 * Reads and writes Groups and their memberships. Implemented with Drizzle on
 * D1. Group rules live in the use cases in `groups.ts`; the store only
 * persists, but checks the membership limits it is given in the same write
 * that adds a member, so two joins can never both slip past a limit.
 */
export class GroupStore extends Context.Service<
  GroupStore,
  {
    /** Stores a new Group with its Group Admin as its first member. */
    readonly insert: (group: Group, admin: Membership) => Effect.Effect<void>
    readonly find: (id: GroupId) => Effect.Effect<Option.Option<Group>>
    readonly findByInvite: (inviteToken: string) => Effect.Effect<Option.Option<Group>>
    /** Writes the name, description, Group Admin and invite token. */
    readonly update: (group: Group) => Effect.Effect<void>
    /** Deletes the Group and every membership in it. */
    readonly delete: (id: GroupId) => Effect.Effect<void>
    /** The Group's members, longest-standing first. */
    readonly members: (id: GroupId) => Effect.Effect<ReadonlyArray<Membership>>
    /**
     * Adds a member unless they already are one, the Group has
     * `limits.members` members, or the Member is already in
     * `limits.groupsPerMember` Groups. Checked in the same write.
     */
    readonly addMember: (
      id: GroupId,
      membership: Membership,
      limits: { readonly members: number; readonly groupsPerMember: number },
    ) => Effect.Effect<"added" | "alreadyMember" | Exclude<GroupLimit, "adminOf">>
    readonly removeMember: (id: GroupId, memberId: MemberId) => Effect.Effect<void>
    /** The Groups a Member is in, newest joined first. */
    readonly groupsOf: (memberId: MemberId) => Effect.Effect<ReadonlyArray<GroupSummary>>
    /** How many Groups a Member is Group Admin of. */
    readonly adminCount: (memberId: MemberId) => Effect.Effect<number>
  }
>()("recipe-dock/GroupStore") {}

/**
 * The Clock port. Every time-based rule reads time through Effect's `Clock`
 * (a `Context.Reference` with a live default), never `Date.now()`, so tests
 * can provide a controllable clock. Use `now` rather than reaching for Date.
 */
export const now: Effect.Effect<number> = Clock.currentTimeMillis
