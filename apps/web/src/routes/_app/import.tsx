import { createFileRoute, useNavigate } from "@tanstack/react-router"

import { PageTitle } from "../../components/app-shell.tsx"
import { ImportForm, type ImportTab } from "../../components/import-form.tsx"
import { joinSharedText, parseString } from "../../lib/share-target.ts"

type ImportMode = "camera" | "photos" | "text"

interface ImportSearch {
  readonly mode?: ImportMode | undefined
  readonly title?: string | undefined
  readonly text?: string | undefined
  readonly url?: string | undefined
  readonly shared?: string | undefined
}

const parseMode = (value: unknown): ImportMode | undefined =>
  value === "camera" || value === "photos" || value === "text" ? value : undefined

const ImportPage = () => {
  const search = Route.useSearch()
  const navigate = useNavigate()

  const initialSharedText = joinSharedText(search)
  const initialTab: ImportTab =
    search.mode === "text" || (search.mode === undefined && initialSharedText !== "")
      ? "text"
      : "photos"

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <PageTitle>Import a recipe</PageTitle>
        <p className="text-sm text-muted-foreground">
          Runs in the background and arrives as an English Draft on My Recipes, with your Original
          kept beside it.
        </p>
      </div>

      <ImportForm
        key={`${initialTab}:${initialSharedText}`}
        initialTab={initialTab}
        initialText={initialSharedText}
        consumeShareTarget={search.shared === "1"}
        layout="page"
        onCancel={() => void navigate({ to: "/recipes" })}
      />
    </div>
  )
}

export const Route = createFileRoute("/_app/import")({
  validateSearch: (raw): ImportSearch => ({
    mode: parseMode(raw["mode"]),
    title: parseString(raw["title"]),
    text: parseString(raw["text"]),
    url: parseString(raw["url"]),
    shared: raw["shared"] === "1" ? "1" : undefined,
  }),
  head: () => ({ meta: [{ title: "Import a recipe - Recipe Dock" }] }),
  component: ImportPage,
})
