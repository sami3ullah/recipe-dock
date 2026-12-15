/**
 * Import and Original domain models and errors.
 *
 * Vocabulary follows GLOSSARY.md:
 * - Import: turning photos (1-5) or pasted text into Draft(s), translated to English.
 * - Original: the photos or text an Import started from, kept with the Drafts as an
 *   owner-only heritage record.
 */
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"

import { ImportId, OriginalId } from "./import-ids.ts"
import { MemberId } from "./member.ts"
import { UploadTarget } from "./photos.ts"
import { PhotoId, RecipeId, RecipeState, Tag } from "./recipe.ts"

export { ImportId, OriginalId }

export const ImportStatus = Schema.Literals([
  "queued",
  "running",
  "waiting_for_budget",
  "failed",
  "not_a_recipe",
  "cancelled",
  "dismissed",
  "done",
])
export type ImportStatus = typeof ImportStatus.Type

export const OriginalKind = Schema.Literals(["photos", "text"])
export type OriginalKind = typeof OriginalKind.Type

export const Original = Schema.Struct({
  id: OriginalId,
  ownerId: MemberId,
  kind: OriginalKind,
  text: Schema.NullOr(Schema.String),
  photoIds: Schema.Array(PhotoId),
  createdAt: Schema.Int,
})
export type Original = typeof Original.Type

export const RecipeImport = Schema.Struct({
  id: ImportId,
  ownerId: MemberId,
  originalId: OriginalId,
  status: ImportStatus,
  retryCount: Schema.Int,
  retryAfter: Schema.NullOr(Schema.Int),
  recipeIds: Schema.Array(RecipeId),
  suggestedTags: Schema.Array(Tag),
  createdAt: Schema.Int,
  updatedAt: Schema.Int,
})
export type RecipeImport = typeof RecipeImport.Type

/** One Draft/Recipe produced by an Import, for the "Found N recipes" list. */
export const ImportRecipeSummary = Schema.Struct({
  id: RecipeId,
  title: Schema.String,
  state: RecipeState,
  openSpotCount: Schema.Int,
})
export type ImportRecipeSummary = typeof ImportRecipeSummary.Type

/** What the UI displays for an Import card or status check. */
export const ImportView = Schema.Struct({
  id: ImportId,
  originalId: OriginalId,
  originalKind: OriginalKind,
  photoCount: Schema.Int,
  status: ImportStatus,
  retryAfter: Schema.NullOr(Schema.Int),
  recipeIds: Schema.Array(RecipeId),
  recipes: Schema.Array(ImportRecipeSummary).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed([])),
  ),
  suggestedTags: Schema.Array(Tag),
  createdAt: Schema.Int,
  updatedAt: Schema.Int,
})
export type ImportView = typeof ImportView.Type

export const CreateImportRequest = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("text"),
    text: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("photos"),
    photoIds: Schema.Array(PhotoId),
  }),
])
export type CreateImportRequest = typeof CreateImportRequest.Type

export const OriginalPhotoUploadRequest = Schema.Struct({
  contentType: Schema.String,
  size: Schema.Int,
})
export type OriginalPhotoUploadRequest = typeof OriginalPhotoUploadRequest.Type

export const OriginalPhotoUpload = Schema.Struct({
  photoId: PhotoId,
  upload: UploadTarget,
})
export type OriginalPhotoUpload = typeof OriginalPhotoUpload.Type

/** The Import does not exist or belongs to someone else. */
export class ImportNotAvailable extends Schema.TaggedError<ImportNotAvailable>()(
  "ImportNotAvailable",
  {},
) {}

/** The Original does not exist or belongs to someone else. */
export class OriginalNotAvailable extends Schema.TaggedError<OriginalNotAvailable>()(
  "OriginalNotAvailable",
  {},
) {}

/** Cancel is only allowed while the Import is still queued. */
export class ImportCannotCancel extends Schema.TaggedError<ImportCannotCancel>()(
  "ImportCannotCancel",
  {},
) {}

/** Retry / Type-it-myself / Dismiss is only allowed on a failed or not-a-recipe Import. */
export class ImportCannotRetry extends Schema.TaggedError<ImportCannotRetry>()(
  "ImportCannotRetry",
  {},
) {}

/** Input text is empty / too long, or photo count is outside 1-5. */
export class ImportInvalidInput extends Schema.TaggedError<ImportInvalidInput>()(
  "ImportInvalidInput",
  { reason: Schema.Literals(["empty_text", "text_too_long", "photo_count"]) },
) {}

/** Workers AI daily Neurons budget exhausted (error 3036 / HTTP 429). */
export class AiBudgetExhausted extends Schema.TaggedError<AiBudgetExhausted>()(
  "AiBudgetExhausted",
  {},
) {}

/** Workers AI call failed with a non-budget error. */
export class AiReadFailed extends Schema.TaggedError<AiReadFailed>()("AiReadFailed", {
  message: Schema.String,
}) {}
