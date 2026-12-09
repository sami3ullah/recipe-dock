/**
 * Operator details for the legal pages, signed-out footers and moderation
 * contact links (#31).
 */
export const legal = {
  /**
   * Whether to show the Legal Notice (Impressum) link in signed-out footers.
   * Required when operating from Germany/EU.
   */
  showLegalNotice: true,
  lastUpdated: "9 December 2026",
  ownerName: "Muhammad Samiullah",
  ownerAddress: "Munich, Germany",
  ownerCountry: "Germany",
  contactEmail: "msami398@gmail.com",
  copyrightYear: new Date().getFullYear(),
  websiteUrl: "https://samidev.me",
  websiteLabel: "samidev.me",
} as const
