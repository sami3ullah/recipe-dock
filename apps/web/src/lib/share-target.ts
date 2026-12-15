const SHARE_TARGET_CACHE = "rd-share-target-v1"

interface SharedTargetMeta {
  readonly title?: string | undefined
  readonly text?: string | undefined
  readonly url?: string | undefined
  readonly files?: ReadonlyArray<{
    readonly key: string
    readonly name: string
    readonly type: string
  }>
}

export type SharedTargetPayload =
  | { readonly kind: "photos"; readonly files: ReadonlyArray<File> }
  | { readonly kind: "text"; readonly text: string }

export const parseString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined

export const joinSharedText = (parts: {
  readonly title?: string | undefined
  readonly text?: string | undefined
  readonly url?: string | undefined
}): string =>
  [parts.title, parts.text, parts.url]
    .filter((part): part is string => part !== undefined && part.trim() !== "")
    .join("\n\n")

const propOf = (obj: object, key: string): unknown =>
  key in obj ? Reflect.get(obj, key) : undefined

const parseSharedTargetMeta = (raw: unknown): SharedTargetMeta | null => {
  if (typeof raw !== "object" || raw === null) return null
  const rawFilesProp = propOf(raw, "files")
  const rawFiles: ReadonlyArray<unknown> = Array.isArray(rawFilesProp) ? rawFilesProp : []
  const files = rawFiles.flatMap((entry) => {
    if (typeof entry !== "object" || entry === null) return []
    const key = propOf(entry, "key")
    const name = propOf(entry, "name")
    const type = propOf(entry, "type")
    if (typeof key !== "string" || typeof name !== "string" || typeof type !== "string") {
      return []
    }
    return [{ key, name, type }]
  })
  return {
    title: parseString(propOf(raw, "title")),
    text: parseString(propOf(raw, "text")),
    url: parseString(propOf(raw, "url")),
    files,
  }
}

/**
 * Reads and deletes any shared text or photos stashed by the service worker's
 * POST /import Web Share Target handler.
 */
export const consumeSharedTarget = async (): Promise<SharedTargetPayload | null> => {
  if (typeof window === "undefined" || !("caches" in window)) return null
  try {
    const cache = await caches.open(SHARE_TARGET_CACHE)
    const metaResponse = await cache.match("/__share-target/meta")
    if (metaResponse === undefined) return null
    const meta = parseSharedTargetMeta(await metaResponse.json())
    if (meta === null) return null

    const loaded = await Promise.all(
      (meta.files ?? []).map(async (entry) => {
        const fileResponse = await cache.match(entry.key)
        if (fileResponse === undefined) return null
        const blob = await fileResponse.blob()
        return new File([blob], entry.name, { type: entry.type || blob.type })
      }),
    )
    const files = loaded.filter((file): file is File => file !== null)
    await caches.delete(SHARE_TARGET_CACHE)

    if (files.length > 0) return { kind: "photos", files }
    const combined = joinSharedText({
      title: meta.title,
      text: meta.text,
      url: meta.url,
    })
    return combined !== "" ? { kind: "text", text: combined } : null
  } catch {
    return null
  }
}
