/**
 * Group limits, tunable at build time. Handing the Group Admin role over,
 * by "Make admin" or by the longest-standing fallback, is always allowed,
 * even past `adminOf`.
 *
 * Effect-free so the browser can import it without the Schema runtime.
 */
export const groupLimits = {
  name: 50,
  description: 300,
  /** Members in one Group. */
  members: 100,
  /** Groups one Member may be in. */
  groupsPerMember: 50,
  /** Groups one Member may be Group Admin of. */
  adminOf: 20,
} as const

export type GroupLimit = "members" | "groupsPerMember" | "adminOf"
