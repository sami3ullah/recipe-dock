import { Button, buttonVariants } from "@recipe-dock/ui/components/button"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { api, dataExportsQuery, failureOf } from "../lib/api.ts"

const formatDateTime = (millis: number) =>
  new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(millis)

const formatDate = (millis: number) =>
  new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(millis)

const statusLabel = (status: string) => {
  switch (status) {
    case "queued":
      return "Queued"
    case "running":
      return "Building ZIP…"
    case "ready":
      return "Ready"
    case "expired":
      return "Expired"
    case "failed":
      return "Failed"
    default:
      return status
  }
}

/**
 * "Download my data" control: lets a Member (including suspended Members)
 * request a ZIP export at most once per 24 hours and download ready archives
 * before their 7-day expiry.
 */
export const DataExportCard = () => {
  const queryClient = useQueryClient()
  const [rateLimitAt, setRateLimitAt] = useState<number | null>(null)
  const { data: exports = [] } = useQuery(dataExportsQuery)

  const requestExport = useMutation({
    mutationFn: () => api.dataExports.request(),
    onSuccess: () => {
      setRateLimitAt(null)
      void queryClient.invalidateQueries({ queryKey: dataExportsQuery.queryKey })
    },
    onError: (error) => {
      const limited = failureOf<"dataExports", "request", "ExportRateLimited">(
        error,
        "ExportRateLimited",
      )
      if (limited !== undefined) {
        setRateLimitAt(limited.nextAllowedAt)
      }
    },
  })

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Download a ZIP containing your profile, all recipes (including drafts and recently deleted
        with their purge date), comments, likes, favorites, group memberships, originals, and cover
        photos. You can request an export once every 24 hours; links expire after 7 days.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-10 px-5"
          disabled={requestExport.isPending}
          onClick={() => requestExport.mutate()}
        >
          {requestExport.isPending ? "Requesting…" : "Download my data"}
        </Button>
        {requestExport.isSuccess ? (
          <output className="text-sm text-muted-foreground">
            Export requested. We’ll notify you when your ZIP is ready.
          </output>
        ) : null}
      </div>
      {rateLimitAt !== null ? (
        <p role="alert" className="text-sm text-destructive">
          You already requested a data export in the last 24 hours. You can request another after{" "}
          {formatDateTime(rateLimitAt)}.
        </p>
      ) : requestExport.isError ? (
        <p role="alert" className="text-sm text-destructive">
          We couldn’t start your data export right now. Please try again.
        </p>
      ) : null}
      {exports.length > 0 ? (
        <ul className="divide-y rounded-xl border bg-background">
          {exports.slice(0, 5).map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
            >
              <div className="flex flex-col gap-0.5">
                <span className="font-medium text-foreground">
                  {statusLabel(item.status)} · requested {formatDateTime(item.requestedAt)}
                </span>
                {item.status === "ready" && item.expiresAt !== null ? (
                  <span className="text-xs text-muted-foreground">
                    Expires {formatDate(item.expiresAt)}
                  </span>
                ) : null}
              </div>
              {item.downloadUrl !== null ? (
                <a
                  href={item.downloadUrl}
                  download="recipe-dock-export.zip"
                  className={buttonVariants({ variant: "default", size: "sm" })}
                >
                  Download ZIP
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
