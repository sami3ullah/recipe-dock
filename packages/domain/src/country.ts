import * as Schema from "effect/Schema"

import { countryCodes } from "./country-codes.ts"

/** A country a Member picked for their profile, as an ISO 3166-1 alpha-2 code. */
export const Country = Schema.Literals(countryCodes)
export type Country = typeof Country.Type
