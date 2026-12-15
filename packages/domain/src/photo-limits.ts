/**
 * A Cover Photo is resized on the Member's device before upload, into two
 * JPEG copies: a large one for the Recipe Overview and a small one for list
 * tiles. The server signs exactly these types and sizes into the upload URLs
 * and checks them again when the upload is confirmed.
 *
 * Effect-free so the browser can import it without the Schema runtime.
 */
export const coverPhotoCopies = {
  /** Long edge in pixels, and the most bytes the copy may have. */
  large: { edge: 1600, maxBytes: 4_000_000 },
  small: { edge: 400, maxBytes: 500_000 },
} as const

export type CoverPhotoCopy = keyof typeof coverPhotoCopies

export const coverPhotoType = "image/jpeg"

/** JPEG quality for both copies. */
export const coverPhotoQuality = 0.8
