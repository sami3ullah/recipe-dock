import * as Schema from "effect/Schema"

import { MemberId, MemberProfile } from "./member.ts"
import { RecipeId } from "./recipe.ts"
import { reportLimits, reportReasons, reportStatuses, reportTargetKinds } from "./report-limits.ts"

export const ReportId = Schema.String.pipe(Schema.brand("ReportId"))
export type ReportId = typeof ReportId.Type

export const ReportReason = Schema.Literals(reportReasons)
export type ReportReason = typeof ReportReason.Type

export const ReportTargetKind = Schema.Literals(reportTargetKinds)
export type ReportTargetKind = typeof ReportTargetKind.Type

export const ReportStatus = Schema.Literals(reportStatuses)
export type ReportStatus = typeof ReportStatus.Type

export const ReportDetails = Schema.Trim.check(Schema.isMaxLength(reportLimits.details))
export type ReportDetails = typeof ReportDetails.Type

export const ModerationReason = Schema.Trim.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(reportLimits.reason),
)
export type ModerationReason = typeof ModerationReason.Type

/** What a Member sends when reporting a Public Recipe or a Comment on one. */
export const NewReport = Schema.Struct({
  reason: ReportReason,
  details: Schema.optionalKey(Schema.NullOr(ReportDetails)),
})
export type NewReport = typeof NewReport.Type

/** Reason required when a Moderator hides content or suspends an account. */
export const ModerationDecision = Schema.Struct({
  reason: ModerationReason,
})
export type ModerationDecision = typeof ModerationDecision.Type

const Millis = Schema.Int

/**
 * A Report filed by a Member against a Public Recipe or a Comment on one.
 * `reporterId` is nullable so open Reports survive Account Deletion (#50)
 * as "deleted Member".
 */
export const Report = Schema.Struct({
  id: ReportId,
  reporterId: Schema.NullOr(MemberId),
  targetKind: ReportTargetKind,
  targetId: Schema.String,
  recipeId: RecipeId,
  reason: ReportReason,
  details: Schema.NullOr(Schema.String),
  status: ReportStatus,
  createdAt: Millis,
  resolvedAt: Schema.NullOr(Millis),
  resolvedBy: Schema.NullOr(MemberId),
  resolutionReason: Schema.NullOr(Schema.String),
})
export type Report = typeof Report.Type

/** One entry in the Moderator queue, with enough context to decide without leaving the queue. */
export const ReportQueueItem = Schema.Struct({
  report: Report,
  reporter: Schema.NullOr(MemberProfile),
  targetAuthor: Schema.NullOr(MemberProfile),
  targetAuthorSuspended: Schema.Boolean,
  recipeTitle: Schema.NullOr(Schema.String),
  commentText: Schema.NullOr(Schema.String),
  targetCurrentlyHidden: Schema.Boolean,
  targetHideReason: Schema.NullOr(Schema.String),
})
export type ReportQueueItem = typeof ReportQueueItem.Type

/** Result of suspending a Member. */
export const SuspensionRecord = Schema.Struct({
  memberId: MemberId,
  reason: Schema.String,
  suspendedAt: Millis,
  removeAt: Millis,
})
export type SuspensionRecord = typeof SuspensionRecord.Type

export class CannotReportOwnContent extends Schema.TaggedError<CannotReportOwnContent>()(
  "CannotReportOwnContent",
  {},
) {}

export class CannotReportTarget extends Schema.TaggedError<CannotReportTarget>()(
  "CannotReportTarget",
  {},
) {}

export class AlreadyReported extends Schema.TaggedError<AlreadyReported>()("AlreadyReported", {}) {}

export class NotModerator extends Schema.TaggedError<NotModerator>()("NotModerator", {}) {}

export class ReportNotFound extends Schema.TaggedError<ReportNotFound>()("ReportNotFound", {
  id: ReportId,
}) {}

export class ReportAlreadyResolved extends Schema.TaggedError<ReportAlreadyResolved>()(
  "ReportAlreadyResolved",
  {},
) {}

export class CannotSuspendSelf extends Schema.TaggedError<CannotSuspendSelf>()(
  "CannotSuspendSelf",
  {},
) {}
