import { type CountryCode, countryCodes } from "@recipe-dock/domain/country-codes"

const known: ReadonlySet<string> = new Set(countryCodes)

export const isCountryCode = (code: string): code is CountryCode => known.has(code)

const names = new Intl.DisplayNames(["en"], { type: "region", fallback: "code" })

/** A country's English name from its ISO code, e.g. "PK" gives "Pakistan". */
export const countryName = (code: string): string => names.of(code) ?? code

/** Every country a Member can pick, sorted by name. */
export const countryOptions: ReadonlyArray<{ readonly code: string; readonly name: string }> =
  countryCodes
    .map((code) => ({ code, name: countryName(code) }))
    .toSorted((a, b) => a.name.localeCompare(b.name, "en"))
