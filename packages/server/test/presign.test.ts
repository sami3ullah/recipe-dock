import { describe, expect, it } from "vitest"

import { presignUrl } from "../src/photos/presign.ts"

describe("Presigning an S3 URL (SigV4 query signing)", () => {
  it("matches AWS's published example", async () => {
    // https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html
    const url = await presignUrl({
      method: "GET",
      url: "https://examplebucket.s3.amazonaws.com/test.txt",
      headers: {},
      region: "us-east-1",
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      date: new Date(Date.UTC(2013, 4, 24)),
      expiresIn: 86_400,
    })

    expect(new URL(url).searchParams.get("X-Amz-Signature")).toBe(
      "aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404",
    )
  })
})
