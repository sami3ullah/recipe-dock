import { readIngredientLine } from "@recipe-dock/domain/ingredient-line"
import { recipeLimits } from "@recipe-dock/domain/recipe-limits"
import { units } from "@recipe-dock/domain/recipe-units"
import { Button } from "@recipe-dock/ui/components/button"
import { Link2Icon, Trash2Icon } from "@recipe-dock/ui/components/icons"
import { Input } from "@recipe-dock/ui/components/input"
import { NativeSelect, NativeSelectOption } from "@recipe-dock/ui/components/native-select"
import { Sheet, SheetContent, SheetTitle } from "@recipe-dock/ui/components/sheet"
import { Switch } from "@recipe-dock/ui/components/switch"
import { type ClipboardEvent, type FormEvent, useState } from "react"

import type { RecipeContent } from "../../lib/api.ts"
import { amountText, isUnit } from "../../lib/recipe-text.ts"
import { IngredientLabel } from "../ingredient-label.tsx"
import { newPartId } from "./editor-model.ts"
import { Composer } from "./composer.tsx"
import { LinkRecipeSheet } from "./link-recipe-sheet.tsx"
import { LabelRow, Question } from "./parts.tsx"
import type { ScreenProps } from "./question-screens.tsx"

type Ingredient = RecipeContent["ingredients"][number]
type Quantity = NonNullable<Ingredient["quantity"]>

/** The Amount dropdown's choices, in decimals. */
const amounts = [
  0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 9, 10, 12,
  15, 20, 25, 30, 40, 50, 60, 75, 80, 100, 120, 125, 150, 175, 200, 250, 300, 350, 400, 450, 500,
  600, 700, 750, 800, 900, 1000,
].map(String)

/** A dropdown value back to a quantity: "" is none, "2-3" a range. */
const quantityOf = (value: string): Quantity | null => readIngredientLine(value)?.quantity ?? null

const selectClass = "w-full [&_select]:h-11 [&_select]:text-base"

/** Amount and Unit dropdowns. A value not on the list (a typed "2-3") gets its own option. */
const AmountUnit = ({
  quantity,
  unit,
  onQuantity,
  onUnit,
}: {
  readonly quantity: Quantity | null
  readonly unit: Ingredient["unit"]
  readonly onQuantity: (quantity: Quantity | null) => void
  readonly onUnit: (unit: Ingredient["unit"]) => void
}) => {
  const value = amountText(quantity)
  return (
    <div className="grid grid-cols-2 gap-2">
      <NativeSelect
        aria-label="Amount"
        value={value}
        onChange={(event) => onQuantity(quantityOf(event.currentTarget.value))}
        className={selectClass}
      >
        <NativeSelectOption value="">No amount</NativeSelectOption>
        {value !== "" && !amounts.includes(value) ? (
          <NativeSelectOption value={value}>{value}</NativeSelectOption>
        ) : null}
        {amounts.map((amount) => (
          <NativeSelectOption key={amount} value={amount}>
            {amount}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <NativeSelect
        aria-label="Unit"
        value={unit ?? ""}
        onChange={(event) => {
          const next = event.currentTarget.value
          onUnit(isUnit(next) ? next : null)
        }}
        className={selectClass}
      >
        <NativeSelectOption value="">No unit</NativeSelectOption>
        {units.map((u) => (
          <NativeSelectOption key={u} value={u}>
            {u}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  )
}

const newIngredient = (line: {
  readonly quantity: Quantity | null
  readonly unit: Ingredient["unit"]
  readonly name: string
  readonly note: string
}): Ingredient => ({
  id: newPartId(),
  sectionId: null,
  linkedRecipeId: null,
  optional: false,
  ...line,
})

/**
 * Typing "250 g chicken" fills Amount and Unit as you type; what the Member
 * picked in the dropdowns is used when the text names no amount or unit.
 */
const IngredientComposer = ({
  onAdd,
  problem,
}: {
  readonly onAdd: (ingredients: ReadonlyArray<Ingredient>) => void
  readonly problem: string | null
}) => {
  const [text, setText] = useState("")
  const [picked, setPicked] = useState<{
    readonly quantity: Quantity | null
    readonly unit: Ingredient["unit"]
  }>({ quantity: null, unit: null })
  const [emptyError, setEmptyError] = useState(false)
  const read = readIngredientLine(text)
  const quantity = read?.quantity ?? picked.quantity
  const unit = read?.unit ?? picked.unit

  const add = (event: FormEvent) => {
    event.preventDefault()
    if (read === null || read.name.length === 0) {
      setEmptyError(true)
      return
    }
    onAdd([newIngredient({ ...read, quantity, unit })])
    setText("")
    setPicked({ quantity: null, unit: null })
    setEmptyError(false)
  }

  /** A pasted list becomes one Ingredient per line; headings like "For the sauce:" are skipped. */
  const paste = (event: ClipboardEvent<HTMLInputElement>) => {
    const lines = event.clipboardData.getData("text").split(/\r?\n/)
    if (lines.length < 2) return
    event.preventDefault()
    const parsed = lines.flatMap((line) => {
      const ingredient = readIngredientLine(line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ""))
      return ingredient === null || ingredient.name.length === 0 ? [] : [newIngredient(ingredient)]
    })
    if (parsed.length > 0) onAdd(parsed)
  }

  return (
    <Composer
      onSubmit={add}
      problem={emptyError ? "Type an ingredient to add it" : problem}
      controls={
        <AmountUnit
          quantity={quantity}
          unit={unit}
          onQuantity={(q) => setPicked((p) => ({ ...p, quantity: q }))}
          onUnit={(u) => setPicked((p) => ({ ...p, unit: u }))}
        />
      }
      addLabel="Add ingredient"
    >
      <Input
        aria-label="Add an ingredient"
        placeholder="Add an ingredient"
        value={text}
        onChange={(event) => {
          setText(event.currentTarget.value)
          setEmptyError(false)
        }}
        onPaste={paste}
        enterKeyHint="send"
        autoCapitalize="sentences"
        autoComplete="off"
        className="h-12 flex-1 text-base md:text-base"
      />
    </Composer>
  )
}

/** Titles of Linked Recipes the Member may open, by Recipe id. */
export type LinkTitles = ReadonlyMap<string, string>

/** "How to make: Garam masala", or null when the Ingredient has no link. */
const linkText = (ingredient: Ingredient, titles: LinkTitles) =>
  ingredient.linkedRecipeId === null
    ? null
    : `How to make: ${titles.get(ingredient.linkedRecipeId) ?? "a recipe you can't open now"}`

/** The "Link a recipe" row, or the current link with Change and Remove. */
const LinkRow = ({
  ingredient,
  titles,
  onLink,
  onUnlink,
}: {
  readonly ingredient: Ingredient
  readonly titles: LinkTitles
  readonly onLink: () => void
  readonly onUnlink: () => void
}) => {
  const linked = linkText(ingredient, titles)
  return linked === null ? (
    <Button
      type="button"
      variant="outline"
      size="lg"
      className="h-12 justify-start gap-2 text-base"
      onClick={onLink}
    >
      <Link2Icon />
      Link a recipe
    </Button>
  ) : (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-sunken px-4 py-3">
      <span className="flex items-center gap-2 font-medium">
        <Link2Icon className="size-4 shrink-0" aria-hidden="true" />
        {linked}
      </span>
      <span className="flex shrink-0 gap-1">
        <Button type="button" variant="ghost" size="sm" onClick={onLink}>
          Change
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onUnlink}>
          Remove
        </Button>
      </span>
    </div>
  )
}

const IngredientSheet = ({
  ingredient,
  titles,
  onLink,
  onChange,
  onDelete,
  onClose,
}: {
  readonly ingredient: Ingredient | undefined
  readonly titles: LinkTitles
  readonly onLink: () => void
  readonly onChange: (changes: Partial<Ingredient>) => void
  readonly onDelete: () => void
  readonly onClose: () => void
}) => (
  <Sheet open={ingredient !== undefined} onOpenChange={(open) => (open ? undefined : onClose())}>
    <SheetContent
      side="bottom"
      showCloseButton={false}
      className="mx-auto max-w-xl rounded-t-3xl p-5"
    >
      {ingredient === undefined ? null : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <SheetTitle className="font-serif text-2xl">Edit ingredient</SheetTitle>
            <Button
              type="button"
              variant="destructive"
              size="icon-lg"
              className="rounded-full"
              aria-label="Delete ingredient"
              onClick={onDelete}
            >
              <Trash2Icon />
            </Button>
          </div>
          <div className="flex flex-col gap-2">
            <LabelRow
              htmlFor="ingredient-name"
              count={{ value: ingredient.name.length, max: recipeLimits.ingredientName }}
            >
              Ingredient
            </LabelRow>
            <Input
              id="ingredient-name"
              value={ingredient.name}
              onChange={(event) => onChange({ name: event.currentTarget.value })}
              className="h-11 text-base md:text-base"
            />
          </div>
          <AmountUnit
            quantity={ingredient.quantity}
            unit={ingredient.unit}
            onQuantity={(quantity) => onChange({ quantity })}
            onUnit={(unit) => onChange({ unit })}
          />
          <div className="flex flex-col gap-2">
            <LabelRow
              htmlFor="ingredient-note"
              optional
              count={{ value: ingredient.note.length, max: recipeLimits.ingredientNote }}
            >
              Note
            </LabelRow>
            <Input
              id="ingredient-note"
              value={ingredient.note}
              placeholder="Finely chopped"
              onChange={(event) => onChange({ note: event.currentTarget.value })}
              className="h-11 text-base md:text-base"
            />
          </div>
          <div className="flex items-center justify-between gap-4 rounded-xl bg-sunken px-4 py-3">
            <span className="flex flex-col">
              <span id="ingredient-optional" className="font-medium">
                Optional
              </span>
              <span className="text-sm text-muted-foreground">People can leave it out</span>
            </span>
            <Switch
              aria-labelledby="ingredient-optional"
              checked={ingredient.optional}
              onCheckedChange={(optional: boolean) => onChange({ optional })}
            />
          </div>
          <LinkRow
            ingredient={ingredient}
            titles={titles}
            onLink={onLink}
            onUnlink={() => onChange({ linkedRecipeId: null })}
          />
          <Button type="button" size="lg" className="h-12 text-base" onClick={onClose}>
            Done
          </Button>
        </div>
      )}
    </SheetContent>
  </Sheet>
)

export const IngredientsScreen = ({
  content,
  change,
  problem,
  recipeId,
  linkTitles,
  onLinkTitle,
}: ScreenProps & {
  /** Null until the Draft is first saved. */
  readonly recipeId: string | null
  readonly linkTitles: LinkTitles
  readonly onLinkTitle: (recipeId: string, title: string) => void
}) => {
  const [editing, setEditing] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const { ingredients } = content
  const update = (id: string, changes: Partial<Ingredient>) =>
    change({ ingredients: ingredients.map((i) => (i.id === id ? { ...i, ...changes } : i)) })

  return (
    <>
      <Question>What goes in?</Question>
      {ingredients.length === 0 ? null : (
        <ul aria-label="Ingredients" className="flex flex-col divide-y rounded-2xl border bg-card">
          {ingredients.map((ingredient) => (
            <li key={ingredient.id}>
              <button
                type="button"
                onClick={() => setEditing(ingredient.id)}
                className="flex w-full flex-col items-start gap-0.5 px-4 py-3 text-left text-base hover:bg-muted"
              >
                <span>
                  {ingredient.name.trim() === "" ? (
                    <span className="text-destructive">No name</span>
                  ) : (
                    <IngredientLabel ingredient={ingredient} />
                  )}
                </span>
                {ingredient.note !== "" || ingredient.optional ? (
                  <small className="text-sm text-muted-foreground">
                    {[ingredient.note, ingredient.optional ? "optional" : ""]
                      .filter((part) => part !== "")
                      .join(" · ")}
                  </small>
                ) : null}
                {ingredient.linkedRecipeId === null ? null : (
                  <small className="flex items-center gap-1 text-sm text-brand-text">
                    <Link2Icon className="size-3.5" aria-hidden="true" />
                    {linkText(ingredient, linkTitles)}
                  </small>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      <IngredientComposer
        problem={problem?.field === "ingredients" ? problem.message : null}
        onAdd={(added) => change({ ingredients: [...ingredients, ...added] })}
      />
      <IngredientSheet
        ingredient={ingredients.find(({ id }) => id === editing)}
        titles={linkTitles}
        onLink={() => setPicking(true)}
        onChange={(changes) => (editing === null ? undefined : update(editing, changes))}
        onDelete={() => {
          // Steps stop using a deleted Ingredient too.
          change({
            ingredients: ingredients.filter(({ id }) => id !== editing),
            steps: content.steps.map((step) => ({
              ...step,
              ingredients: step.ingredients.filter(({ ingredientId }) => ingredientId !== editing),
            })),
          })
          setEditing(null)
        }}
        onClose={() => setEditing(null)}
      />
      <LinkRecipeSheet
        open={picking}
        currentRecipeId={recipeId}
        onPick={(picked) => {
          onLinkTitle(picked.id, picked.title)
          if (editing !== null) update(editing, { linkedRecipeId: picked.id })
          setPicking(false)
        }}
        onClose={() => setPicking(false)}
      />
    </>
  )
}
