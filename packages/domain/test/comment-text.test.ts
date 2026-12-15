import { describe, expect, it } from "vitest"

import { readCommentText } from "../src/comment-text.ts"

const text = (value: string) => ({ type: "text", text: value })
const paragraph = (...lines: ReadonlyArray<ReadonlyArray<unknown>>) => ({
  type: "paragraph",
  lines,
})

describe("Reading a Comment's Markdown subset", () => {
  it("reads plain text as one paragraph", () => {
    expect(readCommentText("So good!")).toEqual([paragraph([text("So good!")])])
  })

  it("keeps line breaks, and a blank line starts a new paragraph", () => {
    expect(readCommentText("Line one\nLine two\n\nNew paragraph")).toEqual([
      paragraph([text("Line one")], [text("Line two")]),
      paragraph([text("New paragraph")]),
    ])
  })

  it("reads bold and italic", () => {
    expect(readCommentText("**very** _really_ *truly*")).toEqual([
      paragraph([
        { type: "bold", children: [text("very")] },
        text(" "),
        { type: "italic", children: [text("really")] },
        text(" "),
        { type: "italic", children: [text("truly")] },
      ]),
    ])
  })

  it("reads italic inside bold", () => {
    expect(readCommentText("**so _very_ good**")).toEqual([
      paragraph([
        {
          type: "bold",
          children: [text("so "), { type: "italic", children: [text("very")] }, text(" good")],
        },
      ]),
    ])
  })

  it("reads bulleted and numbered lists", () => {
    expect(readCommentText("Swaps:\n- ghee\n* butter\n\n1. Marinate\n2. Fry")).toEqual([
      paragraph([text("Swaps:")]),
      { type: "bulletList", items: [[text("ghee")], [text("butter")]] },
      { type: "orderedList", start: 1, items: [[text("Marinate")], [text("Fry")]] },
    ])
  })

  it("reads links, and auto-links raw URLs", () => {
    expect(
      readCommentText("See [my blog](https://example.com/karahi) or https://example.org/x."),
    ).toEqual([
      paragraph([
        text("See "),
        { type: "link", href: "https://example.com/karahi", text: "my blog" },
        text(" or "),
        { type: "link", href: "https://example.org/x", text: "https://example.org/x" },
        text("."),
      ]),
    ])
  })

  it("shows links to anything but http and https as plain text", () => {
    expect(readCommentText("[click](javascript:alert(1))")).toEqual([
      paragraph([text("[click](javascript:alert(1))")]),
    ])
  })

  it.each([["# Heading"], ["> quoted"], ["`code`"], ["<b>html</b>"], ["| a | b |"], ["@bilal"]])(
    "shows %j as plain text",
    (input) => {
      expect(readCommentText(input)).toEqual([paragraph([text(input)])])
    },
  )

  it("leaves unmatched markers as they were typed", () => {
    expect(readCommentText("2 * 3 = 6 and **almost")).toEqual([
      paragraph([text("2 * 3 = 6 and **almost")]),
    ])
  })
})
