import { describe, expect, it } from "vitest"

import { isPdfFile, pdfPageFileName } from "../src/lib/import-pdf.ts"

describe("isPdfFile", () => {
  it("detects PDFs by MIME type or .pdf extension", () => {
    expect(isPdfFile(new File(["%PDF"], "recipe.bin", { type: "application/pdf" }))).toBe(true)
    expect(isPdfFile(new File(["%PDF"], "grandma-notes.PDF", { type: "" }))).toBe(true)
    expect(isPdfFile(new File(["img"], "photo.jpg", { type: "image/jpeg" }))).toBe(false)
    expect(isPdfFile(new File(["txt"], "notes.pdf.txt", { type: "text/plain" }))).toBe(false)
  })
})

describe("pdfPageFileName", () => {
  it("keeps a clean filename for single-page PDFs", () => {
    expect(pdfPageFileName("biryani.pdf", 1, 1)).toBe("biryani.jpg")
    expect(pdfPageFileName("Biryani.PDF", 1, 1)).toBe("Biryani.jpg")
  })

  it("includes page numbers for multi-page PDFs and falls back when stem is empty", () => {
    expect(pdfPageFileName("cookbook.pdf", 2, 4)).toBe("cookbook (page 2).jpg")
    expect(pdfPageFileName(".pdf", 1, 1)).toBe("recipe.jpg")
    expect(pdfPageFileName("   .pdf", 3, 5)).toBe("recipe (page 3).jpg")
  })
})
