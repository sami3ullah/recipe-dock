import { groupLimits } from "@recipe-dock/domain/group-limits"
import { Button } from "@recipe-dock/ui/components/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@recipe-dock/ui/components/field"
import { Input } from "@recipe-dock/ui/components/input"
import { Textarea } from "@recipe-dock/ui/components/textarea"
import { type FormEvent, useState } from "react"

export interface GroupFields {
  readonly name: string
  readonly description: string
}

/**
 * A Group's name (required, up to 50) and description (optional, up to
 * 300), for creating a Group and for the Group Admin's edits.
 */
export const GroupForm = ({
  initial,
  submitLabel,
  busy,
  failed,
  onSubmit,
}: {
  readonly initial: GroupFields
  readonly submitLabel: string
  readonly busy: boolean
  readonly failed: boolean
  readonly onSubmit: (fields: GroupFields) => void
}) => {
  const [name, setName] = useState(initial.name)
  const [description, setDescription] = useState(initial.description)
  const [nameError, setNameError] = useState<string | null>(null)
  const [descriptionError, setDescriptionError] = useState<string | null>(null)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const trimmedName = name.trim()
    const trimmedDescription = description.trim()
    const badName =
      trimmedName.length === 0
        ? "Give your group a name"
        : trimmedName.length > groupLimits.name
          ? `Use up to ${groupLimits.name} characters`
          : null
    const badDescription =
      trimmedDescription.length > groupLimits.description
        ? `Use up to ${groupLimits.description} characters`
        : null
    setNameError(badName)
    setDescriptionError(badDescription)
    if (badName === null && badDescription === null) {
      onSubmit({ name: trimmedName, description: trimmedDescription })
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <FieldGroup>
        <Field data-invalid={nameError === null ? undefined : true}>
          <FieldLabel htmlFor="group-name">Group name</FieldLabel>
          <Input
            id="group-name"
            value={name}
            placeholder="Khan family"
            onChange={(event) => setName(event.currentTarget.value)}
            aria-invalid={nameError === null ? undefined : true}
            className="h-11 text-base md:text-base"
          />
          {nameError === null ? (
            <FieldDescription>
              A family is just a group. Names don't have to be unique.
            </FieldDescription>
          ) : (
            <FieldError>{nameError}</FieldError>
          )}
        </Field>
        <Field data-invalid={descriptionError === null ? undefined : true}>
          <FieldLabel htmlFor="group-description">Description (optional)</FieldLabel>
          <Textarea
            id="group-description"
            value={description}
            placeholder="Who's in it, what you cook together"
            onChange={(event) => setDescription(event.currentTarget.value)}
            aria-invalid={descriptionError === null ? undefined : true}
            className="text-base md:text-base"
          />
          {descriptionError === null ? null : <FieldError>{descriptionError}</FieldError>}
        </Field>
      </FieldGroup>
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          We couldn't save that. Please try again.
        </p>
      ) : null}
      <Button type="submit" size="lg" className="h-11 rounded-full px-5" disabled={busy}>
        {submitLabel}
      </Button>
    </form>
  )
}
