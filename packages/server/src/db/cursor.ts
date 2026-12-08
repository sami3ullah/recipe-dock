/** An opaque list position: a sort timestamp and an id to break ties. */
export const encodeCursor = (at: number, id: string): string => `${at}.${id}`

export const decodeCursor = (
  cursor: string | null,
): { readonly at: number; readonly id: string } | null => {
  const match = cursor === null ? null : /^(\d+)\.(.+)$/.exec(cursor)
  return match === null ? null : { at: Number(match[1]), id: String(match[2]) }
}
