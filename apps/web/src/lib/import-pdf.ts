/**
 * Client-side PDF page rendering for Import: lazily loads pdfjs-dist so the
 * main bundle stays small, renders up to `maxPages` pages to JPEG images
 * sized for Import, and returns standard `File` objects that flow through the
 * same preview, reorder, and R2 upload pipeline as photos.
 */
import { importLimits, importPhotoType } from "@recipe-dock/domain/import-limits"
import type * as PdfJs from "pdfjs-dist"

/** Maximum scale factor for 72 DPI PDF pages (~216 DPI, crisp for small text). */
const MAX_PDF_RENDER_SCALE = 3

export interface PdfRenderResult {
  readonly files: ReadonlyArray<File>
  readonly totalPages: number
  readonly truncated: boolean
}

export const isPdfFile = (file: File): boolean =>
  file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")

export const pdfPageFileName = (
  pdfName: string,
  pageNumber: number,
  totalPages: number,
): string => {
  const base = pdfName.replace(/\.pdf$/i, "").trim() || "recipe"
  return totalPages > 1 ? `${base} (page ${pageNumber}).jpg` : `${base}.jpg`
}

let pdfjsPromise: Promise<typeof PdfJs> | null = null

const loadPdfJs = (): Promise<typeof PdfJs> => {
  if (pdfjsPromise === null) {
    pdfjsPromise = Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ])
      .then(([pdfjs, workerModule]) => {
        pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default
        return pdfjs
      })
      .catch((error: unknown) => {
        pdfjsPromise = null
        throw error
      })
  }
  return pdfjsPromise
}

const encodeCanvasJpeg = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob === null ? reject(new Error("could not encode PDF page as JPEG")) : resolve(blob),
      importPhotoType,
      importLimits.photoQuality,
    )
  })

const renderPageToFile = async (
  doc: PdfJs.PDFDocumentProxy,
  pageNumber: number,
  totalPages: number,
  pdfName: string,
): Promise<File> => {
  const page = await doc.getPage(pageNumber)
  const canvas = document.createElement("canvas")
  try {
    const baseViewport = page.getViewport({ scale: 1 })
    const maxDim = Math.max(baseViewport.width, baseViewport.height)
    const scale = maxDim > 0 ? Math.min(MAX_PDF_RENDER_SCALE, importLimits.photoEdge / maxDim) : 2
    const viewport = page.getViewport({ scale })

    canvas.width = Math.max(1, Math.round(viewport.width))
    canvas.height = Math.max(1, Math.round(viewport.height))

    const context = canvas.getContext("2d")
    if (context === null) throw new Error("no 2D canvas")
    // Fill white so PDFs with transparent backgrounds don't turn black in JPEG.
    context.fillStyle = "#ffffff"
    context.fillRect(0, 0, canvas.width, canvas.height)

    await page.render({ canvas, viewport }).promise
    const blob = await encodeCanvasJpeg(canvas)
    return new File([blob], pdfPageFileName(pdfName, pageNumber, totalPages), {
      type: importPhotoType,
    })
  } finally {
    page.cleanup()
    canvas.width = 0
    canvas.height = 0
  }
}

/**
 * Renders up to `maxPages` pages of a PDF file into JPEG `File` objects.
 * Pages are rendered sequentially to keep memory usage low on phones.
 */
export const renderPdfToImages = async (file: File, maxPages: number): Promise<PdfRenderResult> => {
  const pdfjs = await loadPdfJs()
  const data = new Uint8Array(await file.arrayBuffer())
  const loadingTask = pdfjs.getDocument({ data })
  try {
    const doc = await loadingTask.promise
    const totalPages = doc.numPages
    const pagesToRender = Math.min(totalPages, Math.max(0, maxPages))
    const pageNumbers = Array.from({ length: pagesToRender }, (_, i) => i + 1)

    const files = await pageNumbers.reduce<Promise<Array<File>>>(async (accPromise, pageNumber) => {
      const acc = await accPromise
      const rendered = await renderPageToFile(doc, pageNumber, totalPages, file.name)
      acc.push(rendered)
      return acc
    }, Promise.resolve([]))

    return {
      files,
      totalPages,
      truncated: totalPages > pagesToRender,
    }
  } finally {
    await loadingTask.destroy()
  }
}
