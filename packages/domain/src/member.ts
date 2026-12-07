import * as Schema from "effect/Schema"

/** A Member's identity. The person behind it is identified by their Google `sub`. */
export const MemberId = Schema.String.pipe(Schema.brand("MemberId"))
export type MemberId = typeof MemberId.Type

/** What a Member sees of themselves after signing in. */
export class MemberProfile extends Schema.Class<MemberProfile>("MemberProfile")({
  id: MemberId,
  displayName: Schema.String,
  avatarUrl: Schema.NullOr(Schema.String),
}) {}

export class NotSignedIn extends Schema.TaggedError<NotSignedIn>()("NotSignedIn", {}) {}

export class MemberNotFound extends Schema.TaggedError<MemberNotFound>()("MemberNotFound", {
  id: MemberId,
}) {}
