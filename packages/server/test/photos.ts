/**
 * Cover Photo helpers for API tests. The browser uploads straight to R2 with
 * a presigned URL; there is no R2 S3 endpoint in the Workers test pool, so
 * `uploadAsBrowser` plays R2: it accepts the upload only if the URL's
 * signature holds for the headers the browser would send (so a different
 * size or type is rejected, as R2 rejects it), then stores the bytes in the
 * real local R2 bucket the Worker reads.
 */
import { env } from "cloudflare:workers"

import { presignUrl } from "../src/photos/presign.ts"
import type { setup } from "./harness.ts"
import { json } from "./recipes.ts"

type Api = ReturnType<typeof setup>

export interface UploadTargetJson {
  readonly url: string
  readonly headers: Readonly<Record<string, string>>
}

export interface CoverUploadJson {
  readonly photoId: string
  readonly uploads: { readonly large: UploadTargetJson; readonly small: UploadTargetJson }
}

/** A stand-in JPEG of `size` bytes. */
export const jpeg = (size: number) => {
  const bytes = new Uint8Array(size)
  bytes.set([0xff, 0xd8, 0xff], 0)
  return bytes
}

export const requestCoverUpload = (
  { call }: Api,
  as: string,
  sizes: { readonly large: number; readonly small: number },
  contentType = "image/jpeg",
) =>
  call("/api/photos/covers", {
    as,
    method: "POST",
    ...json({ contentType, sizes }),
  })

const s3 = () => {
  const parsed: unknown = JSON.parse(env.PHOTOS_S3)
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("accessKeyId" in parsed) ||
    !("secretAccessKey" in parsed)
  ) {
    throw new Error("PHOTOS_S3 holds no S3 credentials")
  }
  return {
    accessKeyId: String(parsed.accessKeyId),
    secretAccessKey: String(parsed.secretAccessKey),
  }
}

/** PUTs `body` to a presigned URL the way a browser does, with R2's signature check. */
export const uploadAsBrowser = async (
  target: UploadTargetJson,
  body: Uint8Array,
  contentType = target.headers["content-type"] ?? "",
): Promise<number> => {
  const url = new URL(target.url)
  const params = url.searchParams
  const signature = params.get("X-Amz-Signature")
  const date = params.get("X-Amz-Date") ?? ""
  const signedHeaders = (params.get("X-Amz-SignedHeaders") ?? "").split(";")
  const sent: Record<string, string> = {
    "content-type": contentType,
    "content-length": String(body.byteLength),
  }
  const unsigned = new URL(`${url.origin}${url.pathname}`)
  const expected = await presignUrl({
    method: "PUT",
    url: unsigned.toString(),
    headers: Object.fromEntries(
      signedHeaders.filter((h) => h !== "host").map((h) => [h, sent[h] ?? ""]),
    ),
    region: "auto",
    ...s3(),
    date: new Date(
      Date.UTC(
        Number(date.slice(0, 4)),
        Number(date.slice(4, 6)) - 1,
        Number(date.slice(6, 8)),
        Number(date.slice(9, 11)),
        Number(date.slice(11, 13)),
        Number(date.slice(13, 15)),
      ),
    ),
    expiresIn: Number(params.get("X-Amz-Expires")),
  })
  if (new URL(expected).searchParams.get("X-Amz-Signature") !== signature) return 403
  // Path-style: /{bucket}/{key}
  const key = decodeURIComponent(url.pathname.split("/").slice(2).join("/"))
  await env.PHOTOS.put(key, body, { httpMetadata: { contentType } })
  return 200
}

export const confirmCoverPhoto = ({ call }: Api, as: string, photoId: string) =>
  call(`/api/photos/covers/${photoId}/confirm`, { as, method: "POST" })

/** Requests, uploads and confirms a Cover Photo as `as`. Returns its id. */
export const uploadCoverPhoto = async (api: Api, as: string): Promise<string> => {
  const large = jpeg(120_000)
  const small = jpeg(12_000)
  const res = await requestCoverUpload(api, as, {
    large: large.byteLength,
    small: small.byteLength,
  })
  if (!res.ok) throw new Error(`upload request failed: ${res.status} ${await res.text()}`)
  const { photoId, uploads } = await res.json<CoverUploadJson>()
  await uploadAsBrowser(uploads.large, large)
  await uploadAsBrowser(uploads.small, small)
  const confirmed = await confirmCoverPhoto(api, as, photoId)
  if (!confirmed.ok) throw new Error(`confirm failed: ${confirmed.status}`)
  return photoId
}

export const coverPhoto = (
  { call }: Api,
  as: string,
  recipeId: string,
  photoId: string,
  copy: "large" | "small",
) => call(`/api/recipes/${recipeId}/cover/${photoId}/${copy}`, { as })
