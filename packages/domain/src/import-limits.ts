/**
 * Import limits and photo sizing rules. Effect-free so the browser can
 * import them directly for resizing and validation.
 */
export const importLimits = {
  /** Minimum and maximum photos per photo Import. */
  minPhotos: 1,
  maxPhotos: 5,
  /** Long edge in pixels for resized Import photos (never enlarged). */
  photoEdge: 2560,
  /** JPEG quality for resized Import photos. */
  photoQuality: 0.82,
  /** Maximum encoded bytes per uploaded Import photo. */
  photoMaxBytes: 6_000_000,
  /** Maximum characters for pasted text Import. */
  maxTextChars: 10_000,
  /** Quiet retries on invalid JSON / schema mismatch before failing. */
  maxQuietRetries: 2,
} as const

export const importPhotoType = "image/jpeg"
