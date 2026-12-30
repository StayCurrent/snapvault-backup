import { hmac } from "@noble/hashes/hmac.js";
import { md5, sha1 } from "@noble/hashes/legacy.js";
import { sha256 } from "@noble/hashes/sha2.js";

const hex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const base64 = (bytes: Uint8Array): string => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

export const sha256Hex = (input: string | Uint8Array): string =>
  hex(sha256(typeof input === "string" ? new TextEncoder().encode(input) : input));

export const md5Base64 = (input: Uint8Array): string => base64(md5(input));

export const hmacSha1Base64 = (secret: string, input: string): string =>
  base64(hmac(sha1, utf8ToBytes(secret), utf8ToBytes(input)));

export const hmacSha256Bytes = (key: string | Uint8Array, input: string | Uint8Array): Uint8Array =>
  hmac(
    sha256,
    typeof key === "string" ? utf8ToBytes(key) : key,
    typeof input === "string" ? utf8ToBytes(input) : input,
  );

export const hmacSha256Hex = (key: string | Uint8Array, input: string | Uint8Array): string =>
  hex(hmacSha256Bytes(key, input));

export function bytesToHex(bytes: Uint8Array): string {
  return hex(bytes);
}

export const randomHex = (bytes = 8): string => {
  const data = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(data);
  return hex(data);
};

export const bytesToUtf8 = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);
export const utf8ToBytes = (text: string): Uint8Array => new TextEncoder().encode(text);

/** Copy the exact viewed bytes into an ArrayBuffer accepted by Obsidian's requestUrl. */
export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

/** Deterministic JSON, with object keys sorted recursively. */
export function stableStringify(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("Non-finite numbers are not valid in manifests.");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? "null" : stableStringify(item))).join(",")}]`;
  }
  if (typeof value === "object") {
    const object = value as Record<string, unknown>;
    const entries = Object.keys(object)
      .sort()
      .filter((key) => object[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${stableStringify(object[key])}`);
    return `{${entries.join(",")}}`;
  }
  throw new TypeError(`Unsupported value in canonical JSON: ${typeof value}`);
}

export function deriveSetId(): string {
  return `vs-${randomHex(12)}`;
}

export function derivePlanId(): string {
  return `plan-${randomHex(8)}`;
}
