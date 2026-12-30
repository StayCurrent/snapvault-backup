import { hmacSha256Bytes, hmacSha256Hex, sha256Hex, utf8ToBytes } from "../core/codec";

export interface S3SignInput {
  method: string;
  host: string;
  region: string;
  canonicalUri: string;
  canonicalQuery: string;
  headers: Record<string, string>;
  payloadHash: string;
  accessKeyId: string;
  accessKeySecret: string;
  amzDate: string;
  dateStamp: string;
}

export function sha256Payload(data: Uint8Array): string {
  return sha256Hex(data);
}

export function s3AmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const amzDate = date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return { amzDate, dateStamp: amzDate.slice(0, 8) };
}

/** AWS Signature Version 4 for S3-compatible object storage. */
export function signS3Request(input: S3SignInput): string {
  const entries = Object.entries(input.headers)
    .map(([key, value]) => [key.toLowerCase(), value.trim().replace(/\s+/g, " ")] as const)
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  const signedHeaders = entries.map(([key]) => key).join(";");
  const canonicalHeaders = entries.map(([key, value]) => `${key}:${value}\n`).join("");
  const canonicalRequest = [
    input.method.toUpperCase(),
    input.canonicalUri,
    input.canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    input.payloadHash,
  ].join("\n");
  const scope = `${input.dateStamp}/${input.region}/s3/aws4_request`;
  const canonicalRequestHash = sha256Hex(canonicalRequest);
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    input.amzDate,
    scope,
    canonicalRequestHash,
  ].join("\n");
  const kDate = hmacSha256Bytes(utf8ToBytes(`AWS4${input.accessKeySecret}`), input.dateStamp);
  const kRegion = hmacSha256Bytes(kDate, input.region);
  const kService = hmacSha256Bytes(kRegion, "s3");
  const kSigning = hmacSha256Bytes(kService, "aws4_request");
  const signature = hmacSha256Hex(kSigning, stringToSign);
  return `AWS4-HMAC-SHA256 Credential=${input.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
}

/** Canonical URI encoding for object paths (slashes preserved between segments). */
export function encodeS3Path(path: string): string {
  return path.split("/").map((segment) =>
    encodeURIComponent(segment).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`),
  ).join("/");
}

/** Canonical query string with sorted RFC3986-encoded names and values. */
export function canonicalS3Query(query: URLSearchParams): string {
  return [...query.entries()]
    .map(([key, value]) => [
      encodeURIComponent(key).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`),
      encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`),
    ] as const)
    .sort(([aKey, aValue], [bKey, bValue]) => aKey === bKey ? (aValue < bValue ? -1 : aValue > bValue ? 1 : 0) : aKey < bKey ? -1 : 1)
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
}
