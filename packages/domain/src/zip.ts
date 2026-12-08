/**
 * Minimal, dependency-free ZIP archive writer and reader (STORE method,
 * UTF-8 filenames, IEEE 802.3 CRC-32). Kept pure TypeScript so Data Export
 * runs inside `packages/domain` and stays well within Workers Free CPU limits.
 */

export interface ZipEntry {
  readonly name: string
  readonly data: string | Uint8Array
}

const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let j = 0; j < 8; j++) {
      c = (c & 1) === 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    crc = (crcTable[(crc ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

/** Builds a standard uncompressed (STORE) ZIP archive from `entries`. */
export const buildZip = (entries: ReadonlyArray<ZipEntry>): Uint8Array => {
  const prepared = entries.map((entry) => {
    const nameBytes = encoder.encode(entry.name)
    const dataBytes = typeof entry.data === "string" ? encoder.encode(entry.data) : entry.data
    return { nameBytes, dataBytes, crc: crc32(dataBytes) }
  })

  let localTotal = 0
  let centralTotal = 0
  for (const item of prepared) {
    localTotal += 30 + item.nameBytes.length + item.dataBytes.length
    centralTotal += 46 + item.nameBytes.length
  }

  const out = new Uint8Array(localTotal + centralTotal + 22)
  const view = new DataView(out.buffer)
  const offsets: Array<number> = []

  let pos = 0
  for (const item of prepared) {
    offsets.push(pos)
    // Local file header
    view.setUint32(pos, 0x04034b50, true)
    view.setUint16(pos + 4, 20, true) // version needed: 2.0
    view.setUint16(pos + 6, 0x0800, true) // UTF-8 filename flag
    view.setUint16(pos + 8, 0, true) // compression method: STORE
    view.setUint16(pos + 10, 0, true) // mod time
    view.setUint16(pos + 12, 0, true) // mod date
    view.setUint32(pos + 14, item.crc, true)
    view.setUint32(pos + 18, item.dataBytes.length, true)
    view.setUint32(pos + 22, item.dataBytes.length, true)
    view.setUint16(pos + 26, item.nameBytes.length, true)
    view.setUint16(pos + 28, 0, true) // extra length
    pos += 30
    out.set(item.nameBytes, pos)
    pos += item.nameBytes.length
    out.set(item.dataBytes, pos)
    pos += item.dataBytes.length
  }

  const centralStart = pos
  for (let i = 0; i < prepared.length; i++) {
    const item = prepared[i]!
    const offset = offsets[i]!
    // Central directory file header
    view.setUint32(pos, 0x02014b50, true)
    view.setUint16(pos + 4, 20, true) // version made by
    view.setUint16(pos + 6, 20, true) // version needed
    view.setUint16(pos + 8, 0x0800, true) // UTF-8 flag
    view.setUint16(pos + 10, 0, true) // STORE
    view.setUint16(pos + 12, 0, true) // mod time
    view.setUint16(pos + 14, 0, true) // mod date
    view.setUint32(pos + 16, item.crc, true)
    view.setUint32(pos + 20, item.dataBytes.length, true)
    view.setUint32(pos + 24, item.dataBytes.length, true)
    view.setUint16(pos + 28, item.nameBytes.length, true)
    view.setUint16(pos + 30, 0, true) // extra length
    view.setUint16(pos + 32, 0, true) // comment length
    view.setUint16(pos + 34, 0, true) // disk number
    view.setUint16(pos + 36, 0, true) // internal attrs
    view.setUint32(pos + 38, 0, true) // external attrs
    view.setUint32(pos + 42, offset, true)
    pos += 46
    out.set(item.nameBytes, pos)
    pos += item.nameBytes.length
  }

  const centralSize = pos - centralStart
  // End of central directory record
  view.setUint32(pos, 0x06054b50, true)
  view.setUint16(pos + 4, 0, true) // disk number
  view.setUint16(pos + 6, 0, true) // start disk
  view.setUint16(pos + 8, prepared.length, true)
  view.setUint16(pos + 10, prepared.length, true)
  view.setUint32(pos + 12, centralSize, true)
  view.setUint32(pos + 16, centralStart, true)
  view.setUint16(pos + 20, 0, true) // comment length

  return out
}

/** Reads entries from a STORE ZIP archive into a map of filename -> bytes. */
export const readZipEntries = (zip: Uint8Array): Map<string, Uint8Array> => {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
  const result = new Map<string, Uint8Array>()
  let pos = 0
  while (pos + 30 <= zip.byteLength && view.getUint32(pos, true) === 0x04034b50) {
    const compression = view.getUint16(pos + 8, true)
    if (compression !== 0) {
      throw new Error(`Unsupported ZIP compression method: ${compression}`)
    }
    const size = view.getUint32(pos + 18, true)
    const nameLen = view.getUint16(pos + 26, true)
    const extraLen = view.getUint16(pos + 28, true)
    const nameStart = pos + 30
    const dataStart = nameStart + nameLen + extraLen
    const name = decoder.decode(zip.subarray(nameStart, nameStart + nameLen))
    const data = zip.slice(dataStart, dataStart + size)
    result.set(name, data)
    pos = dataStart + size
  }
  return result
}
