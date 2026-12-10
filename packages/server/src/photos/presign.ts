/**
 * AWS Signature Version 4 query signing ("presigned URLs") for R2's
 * S3-compatible API. Every header passed in is signed, so the uploader must
 * send exactly those values (R2 rejects anything else). Pure WebCrypto, no
 * request is made.
 */
const encoder = new TextEncoder()

const hex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("")

const sha256 = async (text: string) =>
  hex(await crypto.subtle.digest("SHA-256", encoder.encode(text)))

const hmac = async (key: ArrayBuffer | Uint8Array, text: string) => {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  return crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(text))
}

/** RFC 3986 encoding, as SigV4 requires ("!'()*" too). */
const encode = (text: string) =>
  encodeURIComponent(text).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  )

const encodePath = (path: string) =>
  path
    .split("/")
    .map((segment) => encode(decodeURIComponent(segment)))
    .join("/")

/** "20130524T000000Z" */
const amzDate = (date: Date) =>
  date
    .toISOString()
    .replaceAll(/[-:]/g, "")
    .replace(/\.\d{3}/, "")

export interface PresignRequest {
  readonly method: "GET" | "PUT" | "HEAD"
  readonly url: string
  /** Headers to sign besides `host`, which is always signed. */
  readonly headers: Readonly<Record<string, string>>
  readonly region: string
  readonly accessKeyId: string
  readonly secretAccessKey: string
  readonly date: Date
  /** Seconds the URL stays valid. */
  readonly expiresIn: number
}

export const presignUrl = async (request: PresignRequest): Promise<string> => {
  const url = new URL(request.url)
  const time = amzDate(request.date)
  const day = time.slice(0, 8)
  const scope = `${day}/${request.region}/s3/aws4_request`

  const headers = new Map<string, string>([["host", url.host]])
  for (const [name, value] of Object.entries(request.headers)) {
    headers.set(name.toLowerCase(), value.trim())
  }
  const names = [...headers.keys()].toSorted()
  const signedHeaders = names.join(";")

  url.searchParams.set("X-Amz-Algorithm", "AWS4-HMAC-SHA256")
  url.searchParams.set("X-Amz-Credential", `${request.accessKeyId}/${scope}`)
  url.searchParams.set("X-Amz-Date", time)
  url.searchParams.set("X-Amz-Expires", String(request.expiresIn))
  url.searchParams.set("X-Amz-SignedHeaders", signedHeaders)

  const query = [...url.searchParams.entries()]
    .map(([name, value]) => [encode(name), encode(value)] as const)
    .toSorted(([a, av], [b, bv]) => (a === b ? (av < bv ? -1 : 1) : a < b ? -1 : 1))
    .map(([name, value]) => `${name}=${value}`)
    .join("&")

  const canonicalRequest = [
    request.method,
    encodePath(url.pathname),
    query,
    names.map((name) => `${name}:${headers.get(name) ?? ""}\n`).join(""),
    signedHeaders,
    "UNSIGNED-PAYLOAD",
  ].join("\n")

  const stringToSign = ["AWS4-HMAC-SHA256", time, scope, await sha256(canonicalRequest)].join("\n")

  const dateKey = await hmac(encoder.encode(`AWS4${request.secretAccessKey}`), day)
  const regionKey = await hmac(dateKey, request.region)
  const serviceKey = await hmac(regionKey, "s3")
  const signingKey = await hmac(serviceKey, "aws4_request")
  const signature = hex(await hmac(signingKey, stringToSign))

  return `${url.origin}${url.pathname}?${query}&X-Amz-Signature=${signature}`
}
