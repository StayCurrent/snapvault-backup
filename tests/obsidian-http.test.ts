import { beforeEach, describe, expect, it, vi } from "vitest";

const { calls } = vi.hoisted(() => ({
  calls: [] as Array<Record<string, unknown>>,
}));

vi.mock("obsidian", () => ({
  requestUrl: vi.fn(async (param: Record<string, unknown>) => {
    calls.push(param);
    return { status: 200, headers: {}, arrayBuffer: new ArrayBuffer(0) };
  }),
}));

import { ObsidianHttpTransport } from "../src/platform/obsidian-http";

describe("ObsidianHttpTransport", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("passes Content-Type only in headers, never as the separate requestUrl contentType option", async () => {
    const body = new Uint8Array([1, 2, 3]);
    await new ObsidianHttpTransport().send({
      url: "https://example-bucket.oss-cn-hangzhou.aliyuncs.com/snapvault/probe",
      method: "PUT",
      headers: {
        Date: "Fri, 01 Jan 2027 08:00:00 GMT",
        "Content-Type": "application/octet-stream",
        "x-oss-forbid-overwrite": "true",
        Authorization: "OSS test-access-key:test-signature",
      },
      body,
    });

    expect(calls).toHaveLength(1);
    const request = calls[0]!;
    expect(request).not.toHaveProperty("contentType");
    expect(request.headers).toMatchObject({
      "Content-Type": "application/octet-stream",
      "x-oss-forbid-overwrite": "true",
    });
    expect(request.body).toBeInstanceOf(ArrayBuffer);
    expect(new Uint8Array(request.body as ArrayBuffer)).toEqual(body);
    expect(request.throw).toBe(false);
  });

  it("does not add a content type to bodyless requests", async () => {
    await new ObsidianHttpTransport().send({
      url: "https://example-bucket.oss-cn-hangzhou.aliyuncs.com/?list-type=2",
      method: "GET",
      headers: { Date: "Fri, 01 Jan 2027 08:00:00 GMT" },
    });
    expect(calls[0]).not.toHaveProperty("contentType");
    expect(calls[0]).not.toHaveProperty("body");
  });
});
