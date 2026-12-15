import { importLimits } from "@recipe-dock/domain/import-limits"
import { Label } from "@recipe-dock/ui/components/label"
import { Textarea } from "@recipe-dock/ui/components/textarea"
import { cn } from "@recipe-dock/ui/lib/utils"

export interface ImportTextPanelProps {
  readonly id: string
  readonly labelledBy: string
  readonly text: string
  readonly overLimit: boolean
  readonly layout: "sheet" | "page"
  readonly onChange: (next: string) => void
}

export const ImportTextPanel = ({
  id,
  labelledBy,
  text,
  overLimit,
  layout,
  onChange,
}: ImportTextPanelProps) => {
  const inputId = `${id}-input`
  return (
    <div id={id} role="tabpanel" aria-labelledby={labelledBy} className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={inputId}>Recipe text</Label>
        <span
          className={cn(
            "text-xs tabular-nums",
            overLimit ? "font-medium text-destructive" : "text-muted-foreground",
          )}
        >
          {text.trim().length.toLocaleString()} / {importLimits.maxTextChars.toLocaleString()}
        </span>
      </div>
      <Textarea
        id={inputId}
        value={text}
        onChange={(event) => onChange(event.target.value)}
        rows={layout === "sheet" ? 7 : 11}
        placeholder="Paste a recipe in any language — ingredients, steps, notes..."
        className={cn(
          "rounded-2xl bg-card text-base",
          layout === "sheet" ? "min-h-40" : "min-h-56",
        )}
      />
    </div>
  )
}
