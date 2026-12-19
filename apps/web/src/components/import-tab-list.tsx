import { importLimits } from "@recipe-dock/domain/import-limits"
import { FileTextIcon, ImageIcon } from "@recipe-dock/ui/components/icons"
import { TabsList, TabsTab } from "@recipe-dock/ui/components/tabs"
import { cn } from "@recipe-dock/ui/lib/utils"

export type ImportTab = "photos" | "text"

export interface ImportTabListProps {
  readonly photoCount: number
}

const importTabClass =
  "flex h-9 items-center justify-center gap-2 rounded-lg text-sm font-medium data-selected:border data-selected:border-border"

export const ImportTabList = ({ photoCount }: ImportTabListProps) => (
  <TabsList
    aria-label="Import source"
    className="grid w-full grid-cols-2 gap-1 rounded-xl border bg-sunken p-1"
  >
    <TabsTab value="photos" className={importTabClass}>
      <ImageIcon className="size-4" aria-hidden="true" />
      <span>Photos &amp; PDF</span>
      <span
        className={cn(
          "rounded-full px-1.5 py-0.5 text-[11px] leading-none tabular-nums",
          photoCount > 0
            ? "bg-blush text-brand-text dark:bg-accent"
            : "bg-muted text-muted-foreground",
        )}
      >
        {photoCount}/{importLimits.maxPhotos}
      </span>
    </TabsTab>

    <TabsTab value="text" className={importTabClass}>
      <FileTextIcon className="size-4" aria-hidden="true" />
      <span>Paste text</span>
    </TabsTab>
  </TabsList>
)
