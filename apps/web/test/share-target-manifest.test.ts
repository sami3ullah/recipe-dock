import { readFile } from "node:fs/promises"

import { describe, expect, it } from "vitest"

import { pwaManifest } from "../pwa-manifest.ts"

describe("Web Share Target & PWA manifest", () => {
  it("keeps public/manifest.webmanifest identical to vite.config.ts pwaManifest", async () => {
    const raw = await readFile(new URL("../public/manifest.webmanifest", import.meta.url), "utf8")
    const manifest: unknown = JSON.parse(raw)

    expect(manifest).toEqual(pwaManifest)
  })

  it("advertises POST /import multipart share_target accepting images and PDFs", () => {
    expect(pwaManifest.share_target).toEqual({
      action: "/import",
      method: "POST",
      enctype: "multipart/form-data",
      params: {
        title: "title",
        text: "text",
        url: "url",
        files: [
          {
            name: "photos",
            accept: ["image/*", "application/pdf", ".pdf"],
          },
        ],
      },
    })
  })
})
