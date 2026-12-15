import {
  CUISINES,
  FOOD_CATEGORIES,
  MEAL_TYPES,
  type Cuisine,
  type FoodCategory,
  type MealType,
} from "@recipe-dock/domain/filter-vocabularies"
import { CheckIcon } from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"

function FacetChip({
  label,
  on,
  onToggle,
}: {
  readonly label: string
  readonly on: boolean
  readonly onToggle: () => void
}) {
  return (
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
      {label}
    </button>
  )
}

function FacetGroupPicker<T extends string>({
  legend,
  options,
  selected,
  onChange,
}: {
  readonly legend: string
  readonly options: ReadonlyArray<T>
  readonly selected: ReadonlyArray<T>
  readonly onChange: (next: ReadonlyArray<T>) => void
}) {
  const toggle = (value: T) => {
    if (selected.includes(value)) {
      onChange(selected.filter((item) => item !== value))
    } else {
      onChange([...selected, value])
    }
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">
        {legend} <span className="font-normal text-muted-foreground">optional</span>
      </legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <FacetChip
            key={option}
            label={option}
            on={selected.includes(option)}
            onToggle={() => toggle(option)}
          />
        ))}
      </div>
    </fieldset>
  )
}

export function FacetPickers({
  mealTypes,
  cuisines,
  foodCategories,
  onMealTypesChange,
  onCuisinesChange,
  onFoodCategoriesChange,
}: {
  readonly mealTypes: ReadonlyArray<MealType>
  readonly cuisines: ReadonlyArray<Cuisine>
  readonly foodCategories: ReadonlyArray<FoodCategory>
  readonly onMealTypesChange: (next: ReadonlyArray<MealType>) => void
  readonly onCuisinesChange: (next: ReadonlyArray<Cuisine>) => void
  readonly onFoodCategoriesChange: (next: ReadonlyArray<FoodCategory>) => void
}) {
  return (
    <>
      <FacetGroupPicker
        legend="Meal Type"
        options={MEAL_TYPES}
        selected={mealTypes}
        onChange={onMealTypesChange}
      />
      <FacetGroupPicker
        legend="Cuisine"
        options={CUISINES}
        selected={cuisines}
        onChange={onCuisinesChange}
      />
      <FacetGroupPicker
        legend="Food Category"
        options={FOOD_CATEGORIES}
        selected={foodCategories}
        onChange={onFoodCategoriesChange}
      />
    </>
  )
}

export function FacetBadges({
  cuisines,
  mealTypes,
  foodCategories,
}: {
  readonly cuisines: ReadonlyArray<Cuisine>
  readonly mealTypes: ReadonlyArray<MealType>
  readonly foodCategories: ReadonlyArray<FoodCategory>
}) {
  const items = [...cuisines, ...mealTypes, ...foodCategories]
  if (items.length === 0) return null
  return (
    <ul aria-label="Categories" className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li
          key={item}
          className="rounded-full border bg-sunken px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
        >
          {item}
        </li>
      ))}
    </ul>
  )
}
