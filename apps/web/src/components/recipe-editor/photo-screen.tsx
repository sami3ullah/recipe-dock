import { normalTag, tagLimits } from "@recipe-dock/domain/recipe-tags"
import { Button } from "@recipe-dock/ui/components/button"
import { CheckIcon, ImagePlusIcon, PlusIcon } from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useQuery } from "@tanstack/react-query"
import { type ChangeEvent, type FormEvent, useEffect, useState } from "react"

import { tagSuggestionsQuery } from "../../lib/api.ts"
import { uploadCoverPhoto } from "../../lib/cover-photo.ts"
import { CoverPhoto } from "../recipe-view.tsx"
import { FacetPickers } from "./facet-pickers.tsx"
import { FieldProblem, Question } from "./parts.tsx"
import type { ScreenProps } from "./question-screens.tsx"

/** A photo picked in this session, shown from memory rather than fetched back. */
interface Picked {
  readonly id: string
  readonly url: string
}

type Upload = "idle" | "uploading" | "failed"

/** One tappable photo area: tap to pick a photo, resized on the device and uploaded. */
const CoverPhotoPicker = ({
  recipeId,
  photoId,
  onChange,
}: {
  readonly recipeId: string | null
  readonly photoId: string | null
  readonly onChange: (photoId: string | null) => void
}) => {
  const [upload, setUpload] = useState<Upload>("idle")
  const [picked, setPicked] = useState<Picked | null>(null)
  // Each picked photo's object URL is freed once it is replaced or the screen closes.
  useEffect(() => (picked === null ? undefined : () => URL.revokeObjectURL(picked.url)), [picked])
  const preview = picked !== null && picked.id === photoId ? picked.url : null

  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ""
    if (file === undefined) return
    setUpload("uploading")
    try {
      const uploaded = await uploadCoverPhoto(file)
      setPicked({ id: uploaded.photoId, url: URL.createObjectURL(uploaded.preview) })
      onChange(uploaded.photoId)
      setUpload("idle")
    } catch {
      setUpload("failed")
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <label
        className={cn(
          "relative flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border border-dashed bg-card text-center transition-colors hover:bg-muted has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
          photoId !== null && "border-solid",
        )}
      >
        <input
          type="file"
          accept="image/*"
          aria-label={photoId === null ? "Add a cover photo" : "Change the cover photo"}
          className="absolute inset-0 cursor-pointer opacity-0"
          onChange={(event) => void pick(event)}
        />
        {photoId === null ? (
          <>
            <ImagePlusIcon className="size-8 text-muted-foreground" aria-hidden="true" />
            <span className="font-medium">Add a cover photo</span>
          </>
        ) : (
          <CoverPhoto
            recipeId={recipeId}
            photoId={photoId}
            copy="large"
            src={preview}
            alt="Cover photo"
            className="absolute inset-0 size-full"
          />
        )}
        {upload === "uploading" ? (
          <output className="absolute inset-x-0 bottom-0 bg-background/90 py-2 text-sm font-medium">
            Adding your photo...
          </output>
        ) : null}
      </label>
      <FieldProblem
        message={upload === "failed" ? "That photo didn't upload. Please try another one." : null}
      />
      {photoId === null ? null : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-start text-muted-foreground"
          onClick={() => onChange(null)}
        >
          Remove photo
        </Button>
      )}
    </div>
  )
}

const TagChip = ({
  tag,
  on,
  onToggle,
}: {
  readonly tag: string
  readonly on: boolean
  readonly onToggle: () => void
}) => (
  <button
    type="button"
    aria-pressed={on}
    onClick={onToggle}
    className={cn(
      "flex h-8 items-center gap-1 rounded-full border px-3 text-sm transition-colors hover:bg-muted",
      on && "border-primary bg-blush text-brand-text hover:bg-blush dark:bg-accent",
    )}
  >
    {on ? <CheckIcon className="size-3.5" aria-hidden="true" /> : null}
    {tag}
  </button>
)

/** The suggested Tags plus the Member's own, and "+ New tag", which turns into an input. */
const TagPicker = ({
  tags,
  onChange,
}: {
  readonly tags: ReadonlyArray<string>
  readonly onChange: (tags: ReadonlyArray<string>) => void
}) => {
  const { data } = useQuery(tagSuggestionsQuery)
  const [writing, setWriting] = useState(false)
  const [text, setText] = useState("")
  const [problem, setProblem] = useState<string | null>(null)
  const offered = [...new Set([...(data?.suggested ?? []), ...(data?.yours ?? []), ...tags])]
  const full = tags.length >= tagLimits.count
  const tooMany = `Up to ${tagLimits.count} tags`

  const toggle = (tag: string) => {
    if (tags.includes(tag)) {
      onChange(tags.filter((t) => t !== tag))
      setProblem(null)
    } else if (full) setProblem(tooMany)
    else onChange([...tags, tag])
  }

  const add = (event: FormEvent) => {
    event.preventDefault()
    const tag = normalTag(text)
    if (tag === "") {
      setProblem("Type a tag to add it")
      return
    }
    if (!tags.includes(tag)) {
      if (full) {
        setProblem(tooMany)
        return
      }
      onChange([...tags, tag])
    }
    setText("")
    setProblem(null)
    setWriting(false)
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">
        Tags <span className="font-normal text-muted-foreground">optional</span>
      </legend>
      <div className="flex flex-wrap gap-1.5">
        {offered.map((tag) => (
          <TagChip key={tag} tag={tag} on={tags.includes(tag)} onToggle={() => toggle(tag)} />
        ))}
        {writing ? (
          <form onSubmit={add} noValidate className="flex">
            <input
              // oxlint-disable-next-line jsx-a11y/no-autofocus -- it opens because the Member asked for it
              autoFocus
              aria-label="New tag"
              value={text}
              maxLength={tagLimits.length}
              onChange={(event) => {
                setText(event.currentTarget.value)
                setProblem(null)
              }}
              onBlur={() => (text.trim() === "" ? setWriting(false) : undefined)}
              enterKeyHint="done"
              className="h-8 w-40 rounded-full border border-primary bg-card px-3 text-sm outline-none"
            />
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setWriting(true)}
            className="flex h-8 items-center gap-1 rounded-full border border-dashed px-3 text-sm text-muted-foreground hover:bg-muted"
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
            New tag
          </button>
        )}
      </div>
      <FieldProblem message={problem} />
    </fieldset>
  )
}

export const PhotoScreen = ({
  content,
  change,
  recipeId,
}: ScreenProps & { readonly recipeId: string | null }) => (
  <>
    <Question>Photo and tags</Question>
    <CoverPhotoPicker
      recipeId={recipeId}
      photoId={content.coverPhotoId}
      onChange={(coverPhotoId) => change({ coverPhotoId })}
    />
    <FacetPickers
      mealTypes={content.mealTypes}
      cuisines={content.cuisines}
      foodCategories={content.foodCategories}
      onMealTypesChange={(mealTypes) => change({ mealTypes })}
      onCuisinesChange={(cuisines) => change({ cuisines })}
      onFoodCategoriesChange={(foodCategories) => change({ foodCategories })}
    />
    <TagPicker tags={content.tags} onChange={(tags) => change({ tags })} />
  </>
)
