import { describe, expect, it } from "vitest"

import {
  accountDeletionGraceDays,
  accountEraseAt,
  accountErasureDueBefore,
  matchesDeleteConfirmation,
} from "../src/account-limits.ts"
import {
  dataExportExpiryDays,
  dataExportRateLimitHours,
  exportExpiresAt,
  exportNextAllowedAt,
} from "../src/data-export-limits.ts"
import { formatNotification } from "../src/notification-format.ts"

const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000

describe("Data Export time rules", () => {
  it("rate-limits exports to once per 24 hours and expires links after 7 days", () => {
    const t0 = 1_700_000_000_000
    expect(dataExportRateLimitHours).toBe(24)
    expect(dataExportExpiryDays).toBe(7)
    expect(exportNextAllowedAt(t0)).toBe(t0 + 24 * HOUR)
    expect(exportExpiresAt(t0)).toBe(t0 + 7 * DAY)
  })

  it("formats data_export_ready notifications", () => {
    expect(
      formatNotification({
        kind: "data_export_ready",
        leadActor: null,
        actorCount: 0,
        targetTitle: null,
        groupName: null,
      }),
    ).toBe("Your data export is ready to download (expires in 7 days)")
  })
})

describe("Account Deletion rules", () => {
  it("uses a 30-day grace period", () => {
    const t0 = 1_700_000_000_000
    expect(accountDeletionGraceDays).toBe(30)
    expect(accountEraseAt(t0)).toBe(t0 + 30 * DAY)
    expect(accountErasureDueBefore(t0 + 30 * DAY)).toBe(t0)
  })

  it("accepts only the word delete (trimmed, case-insensitive)", () => {
    expect(matchesDeleteConfirmation("delete")).toBe(true)
    expect(matchesDeleteConfirmation("  DELETE  ")).toBe(true)
    expect(matchesDeleteConfirmation("Delete")).toBe(true)
    expect(matchesDeleteConfirmation("")).toBe(false)
    expect(matchesDeleteConfirmation("del")).toBe(false)
    expect(matchesDeleteConfirmation("delete my account")).toBe(false)
  })
})
