import * as Schema from "effect/Schema"

export const ImportId = Schema.String.pipe(Schema.brand("ImportId"))
export type ImportId = typeof ImportId.Type

export const OriginalId = Schema.String.pipe(Schema.brand("OriginalId"))
export type OriginalId = typeof OriginalId.Type
