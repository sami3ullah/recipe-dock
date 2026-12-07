// The tree is read from text that never changes under it, so a node's
// position is its identity.
/* oxlint-disable react/no-array-index-key */
import {
  type CommentBlock,
  type CommentInline,
  type CommentLine,
  readCommentText,
} from "@recipe-dock/domain/comment-text"
import { Fragment } from "react"

const InlineNode = ({ node }: { readonly node: CommentInline }) => {
  if (node.type === "text") return node.text
  if (node.type === "link") {
    // Member-written links: new tab, no endorsement.
    return (
      <a
        href={node.href}
        target="_blank"
        rel="nofollow ugc"
        className="break-words text-primary underline underline-offset-2"
      >
        {node.text}
      </a>
    )
  }
  const children = <Inline nodes={node.children} />
  return node.type === "bold" ? <strong>{children}</strong> : <em>{children}</em>
}

const Inline = ({ nodes }: { readonly nodes: CommentLine }) =>
  nodes.map((node, i) => <InlineNode key={i} node={node} />)

const Items = ({ items }: { readonly items: ReadonlyArray<CommentLine> }) =>
  items.map((item, i) => (
    <li key={i}>
      <Inline nodes={item} />
    </li>
  ))

const Block = ({ block }: { readonly block: CommentBlock }) => {
  if (block.type === "bulletList") {
    return (
      <ul className="list-disc pl-5">
        <Items items={block.items} />
      </ul>
    )
  }
  if (block.type === "orderedList") {
    return (
      <ol start={block.start} className="list-decimal pl-5">
        <Items items={block.items} />
      </ol>
    )
  }
  return (
    <p>
      {block.lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 ? <br /> : null}
          <Inline nodes={line} />
        </Fragment>
      ))}
    </p>
  )
}

/**
 * A Comment's text in its Markdown subset, rendered as elements (never as
 * HTML), so nothing a Member writes becomes markup.
 */
export const CommentBody = ({ text }: { readonly text: string }) => (
  <div className="flex flex-col gap-2 break-words">
    {readCommentText(text).map((block, i) => (
      <Block key={i} block={block} />
    ))}
  </div>
)
