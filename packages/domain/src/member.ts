import * as Schema from "effect/Schema"

import { Country } from "./country.ts"

/** A Member's identity. The person behind it is identified by their Google `sub`. */
export const MemberId = Schema.String.pipe(Schema.brand("MemberId"))
export type MemberId = typeof MemberId.Type

/**
 * A name a Member chooses for themselves: trimmed, 1-40 characters, not
 * unique. Once a Member sets one, Google never overwrites it.
 */
export const DisplayName = Schema.Trim.check(Schema.isMinLength(1), Schema.isMaxLength(40))
export type DisplayName = typeof DisplayName.Type

/**
 * A Member as others see them: name, avatar and country. Never their email.
 * `displayName` starts as the Member's Google name.
 */
export class MemberProfile extends Schema.Class<MemberProfile>("MemberProfile")({
  id: MemberId,
  displayName: Schema.String,
  avatarUrl: Schema.NullOr(Schema.String),
  country: Schema.NullOr(Country),
}) {}

/** What a Member may change about their own profile. Omitted fields stay as they are. */
export class ProfileChanges extends Schema.Class<ProfileChanges>("ProfileChanges")({
  displayName: Schema.optionalKey(DisplayName),
  /** `null` removes the country. */
  country: Schema.optionalKey(Schema.NullOr(Country)),
}) {}

export class NotSignedIn extends Schema.TaggedError<NotSignedIn>()("NotSignedIn", {}) {}

/**
 * The Member's account is suspended. Returned on sign-in / API calls with
 * the reason and the date (30 days after suspension) when the account is
 * removed; the Member can still download their data until then (#50).
 */
export class AccountSuspended extends Schema.TaggedError<AccountSuspended>()("AccountSuspended", {
  reason: Schema.String,
  suspendedAt: Schema.Int,
  removeAt: Schema.Int,
}) {}

/**
 * The Member started Account Deletion and is within the 30-day grace period.
 * Signing in offers "Restore it?", bringing everything back except Group Admin roles.
 */
export class AccountPendingDeletion extends Schema.TaggedError<AccountPendingDeletion>()(
  "AccountPendingDeletion",
  {
    deletionScheduledAt: Schema.Int,
    eraseAt: Schema.Int,
  },
) {}

/** Account Deletion requires typing "delete" to confirm. */
export class DeleteConfirmationMismatch extends Schema.TaggedError<DeleteConfirmationMismatch>()(
  "DeleteConfirmationMismatch",
  {},
) {}

/** Confirmation payload for starting Account Deletion. */
export const DeleteAccountRequest = Schema.Struct({
  confirmation: Schema.String,
})
export type DeleteAccountRequest = typeof DeleteAccountRequest.Type

/** Response when Account Deletion is scheduled. */
export const AccountDeletionScheduled = Schema.Struct({
  deletionScheduledAt: Schema.Int,
  eraseAt: Schema.Int,
})
export type AccountDeletionScheduled = typeof AccountDeletionScheduled.Type

/** Private moderation and deletion state of a Member; never included in `MemberProfile`. */
export interface MemberAccountState {
  readonly isModerator: boolean
  readonly suspendedAt: number | null
  readonly suspensionReason: string | null
  readonly deletionScheduledAt: number | null
}

export class MemberNotFound extends Schema.TaggedError<MemberNotFound>()("MemberNotFound", {
  id: MemberId,
}) {}
