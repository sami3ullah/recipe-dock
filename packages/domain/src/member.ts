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

export class MemberNotFound extends Schema.TaggedError<MemberNotFound>()("MemberNotFound", {
  id: MemberId,
}) {}
