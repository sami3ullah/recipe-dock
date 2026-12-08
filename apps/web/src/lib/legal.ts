/**
 * PLACEHOLDERS. The final legal wording, and the owner's name, address and
 * country, are a build-time task (#31, spec "Build-time checks"). Replace
 * these before launch; every legal page reads them from here.
 */
export const legal = {
  /**
   * Whether to show the Legal Notice (Impressum) link in signed-out footers.
   * Required when operating from Germany/EU; set to `false` if not required
   * in the operator's country before deploy.
   */
  showLegalNotice: true,
  lastUpdated: "7 December 2026",
  ownerName: "[Owner's full name]",
  ownerAddress: "[Street and number], [Postcode] [City], [Country]",
  ownerCountry: "[Country of residence]",
  contactEmail: "hello@[recipe-dock-domain]",
} as const
