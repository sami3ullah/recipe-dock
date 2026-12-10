import * as Schema from "effect/Schema"

import { MemberId } from "./member.ts"

export const DataExportId = Schema.String.pipe(Schema.brand("DataExportId"))
export type DataExportId = typeof DataExportId.Type

export const DataExportStatus = Schema.Literals(["queued", "running", "ready", "failed", "expired"])
export type DataExportStatus = typeof DataExportStatus.Type

/** A stored Data Export job. */
export const DataExport = Schema.Struct({
  id: DataExportId,
  ownerId: MemberId,
  status: DataExportStatus,
  r2Key: Schema.NullOr(Schema.String),
  sizeBytes: Schema.NullOr(Schema.Int),
  requestedAt: Schema.Int,
  completedAt: Schema.NullOr(Schema.Int),
  expiresAt: Schema.NullOr(Schema.Int),
})
export type DataExport = typeof DataExport.Type

/** What the Member sees in Settings or on the Suspension screen. */
export const DataExportView = Schema.Struct({
  id: DataExportId,
  status: DataExportStatus,
  sizeBytes: Schema.NullOr(Schema.Int),
  requestedAt: Schema.Int,
  completedAt: Schema.NullOr(Schema.Int),
  expiresAt: Schema.NullOr(Schema.Int),
  downloadUrl: Schema.NullOr(Schema.String),
})
export type DataExportView = typeof DataExportView.Type

/** The Member already requested a Data Export in the last 24 hours. */
export class ExportRateLimited extends Schema.TaggedError<ExportRateLimited>()(
  "ExportRateLimited",
  {
    nextAllowedAt: Schema.Int,
  },
) {}

/** The Data Export does not exist, belongs to someone else, isn't ready, or expired. */
export class ExportNotAvailable extends Schema.TaggedError<ExportNotAvailable>()(
  "ExportNotAvailable",
  {},
) {}
