/**
 * The Markdown subset a Comment may use: bold, italic, bulleted and numbered
 * lists, line breaks and links (http and https only; raw URLs link too).
 * Everything else, headings, quotes, code, images, HTML, tables, mentions,
 * reads as the plain text the Member typed.
 *
 * It returns a tree, never HTML, so the browser renders it as elements and
 * nothing a Member writes can become markup.
 *
 * Effect-free so the browser can import it without the Schema runtime.
 */

export type CommentInline =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "bold"; readonly children: ReadonlyArray<CommentInline> }
  | { readonly type: "italic"; readonly children: ReadonlyArray<CommentInline> }
  | { readonly type: "link"; readonly href: string; readonly text: string }

/** One line of a paragraph, or one list item. */
export type CommentLine = ReadonlyArray<CommentInline>

export type CommentBlock =
  | { readonly type: "paragraph"; readonly lines: ReadonlyArray<CommentLine> }
  | { readonly type: "bulletList"; readonly items: ReadonlyArray<CommentLine> }
  | {
      readonly type: "orderedList"
      readonly start: number
      readonly items: ReadonlyArray<CommentLine>
    }

const LINK = /^\[([^\]\n]+)\]\((https?:\/\/[^\s()]+)\)/
const RAW_URL = /^https?:\/\/[^\s<>()[\]]+/
/** Punctuation that ends a sentence rather than a URL. */
const TRAILING_PUNCTUATION = /[.,!?;:'"]+$/
const WORD_CHAR = /[\p{L}\p{N}]/u

const isWordChar = (char: string | undefined) => char !== undefined && WORD_CHAR.test(char)

/**
 * Where the emphasis opened by `marker` at `from` closes, or -1. The text
 * between must not be empty or start or end with a space ("2 * 3 * 4" stays
 * as typed), and `_` must sit at word edges so snake_case stays as typed.
 */
const closingMarker = (s: string, marker: string, from: number) => {
  const start = from + marker.length
  if (marker === "_" && isWordChar(s[from - 1])) return -1
  let end = s.indexOf(marker, start)
  while (end !== -1) {
    const inner = s.slice(start, end)
    const fits =
      inner.length > 0 &&
      inner.trim() === inner &&
      // A lone `*` must not be the first half of a `**`.
      !(marker === "*" && s[end + 1] === "*") &&
      !(marker === "_" && isWordChar(s[end + 1]))
    if (fits) return end
    end = s.indexOf(marker, end + 1)
  }
  return -1
}

const readInline = (s: string): Array<CommentInline> => {
  const nodes: Array<CommentInline> = []
  let text = ""
  const flush = () => {
    if (text !== "") nodes.push({ type: "text", text })
    text = ""
  }

  let i = 0
  while (i < s.length) {
    const rest = s.slice(i)

    const link = LINK.exec(rest)
    if (link !== null) {
      flush()
      nodes.push({ type: "link", href: link[2] ?? "", text: link[1] ?? "" })
      i += link[0].length
      continue
    }

    const url = isWordChar(s[i - 1]) ? null : RAW_URL.exec(rest)
    if (url !== null) {
      const href = url[0].replace(TRAILING_PUNCTUATION, "")
      if (href.length > "https://".length) {
        flush()
        nodes.push({ type: "link", href, text: href })
        i += href.length
        continue
      }
    }

    const marker = rest.startsWith("**")
      ? "**"
      : rest[0] === "*" || rest[0] === "_"
        ? rest[0]
        : null
    if (marker !== null) {
      const end = closingMarker(s, marker, i)
      if (end !== -1) {
        flush()
        nodes.push({
          type: marker === "**" ? "bold" : "italic",
          children: readInline(s.slice(i + marker.length, end)),
        })
        i = end + marker.length
        continue
      }
    }

    text += s[i]
    i++
  }
  flush()
  return nodes
}

const BULLET = /^\s*[-*+]\s+(.*)$/
const NUMBERED = /^\s*(\d{1,9})[.)]\s+(.*)$/

/** Reads a Comment into blocks of lines and list items. */
export const readCommentText = (input: string): ReadonlyArray<CommentBlock> => {
  const blocks: Array<CommentBlock> = []
  let lines: Array<CommentLine> = []
  let kind: "paragraph" | "bulletList" | "orderedList" | null = null
  let start = 1

  const close = () => {
    if (kind === "paragraph") blocks.push({ type: "paragraph", lines })
    if (kind === "bulletList") blocks.push({ type: "bulletList", items: lines })
    if (kind === "orderedList") blocks.push({ type: "orderedList", start, items: lines })
    kind = null
    lines = []
  }
  const add = (next: NonNullable<typeof kind>, line: string) => {
    if (kind !== next) close()
    kind = next
    lines.push(readInline(line))
  }

  for (const line of input.replace(/\r\n?/g, "\n").split("\n")) {
    if (line.trim() === "") {
      close()
      continue
    }
    const bullet = BULLET.exec(line)
    if (bullet !== null) {
      add("bulletList", bullet[1] ?? "")
      continue
    }
    const numbered = NUMBERED.exec(line)
    if (numbered !== null) {
      if (kind !== "orderedList") {
        close()
        start = Number(numbered[1])
      }
      add("orderedList", numbered[2] ?? "")
      continue
    }
    add("paragraph", line)
  }
  close()
  return blocks
}
