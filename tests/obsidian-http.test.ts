import { beforeEach, describe, expect, it, vi } from "vitest";

interface FakeResponse {
  status: number;
  headers: Record<string, string>;
  arrayBuffer: ArrayBuffer;
}

const { state } = vi.hoisted(() => ({
  state: {
    calls: [] as Array<Record<string, unknown>>,
    responses: [] as Array<FakeResponse | Error>,
  },
}));

function response(status: number, text = ""): FakeResponse {
  const bytes = new TextEncoder().encode(text);
  const arrayBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(arrayBuffer).set(bytes);
  return { status, headers: {}, arrayBuffer };
}

vi.mock("obsidian", () => ({
  requestUrl: vi.fn(async (param: Record<string, unknown>) => {
    state.calls.push(param);
    const next = state.responses.shift();
    if (next instanceof Error) throw next;
    return next ?? response(200);
  }),
}));

import { ObsidianHttpTransport } from "../src/platform/obsidian-http";

const body = new Uint8Array([1, 2, 3]);
const putRequest = {
  url: "https://example-bucket.oss-cn-hangzhou.aliyuncs.com/snapvault/probe",
  method: "PUT",
  headers: {
    Date: "Fri, 01 Jan 2027 08:00:00 GMT",
    "Content-Type": "application/octet-stream",
    "x-oss-forbid-overwrite": "true",
    Authorization: "OSS test-access-key:test-signature",
  },
  body,
};

describe("ObsidianHttpTransport", () => {
  beforeEach(() => {
    state.calls.length = 0;
    state.responses.length = 0;
  });

  it("passes Content-Type only in headers by default", async () => {
    await new ObsidianHttpTransport().send(putRequest);

    expect(state.calls).toHaveLength(1);
    const request = state.calls[0]!;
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
    expect(state.calls[0]).not.toHaveProperty("contentType");
    expect(state.calls[0]).not.toHaveProperty("body");
  });

  it("retries with the contentType parameter and no duplicate header after a signature mismatch", async () => {
    const transport = new ObsidianHttpTransport();
    state.responses.push(
      response(403, "<Error><Code>SignatureDoesNotMatch</Code></Error>"),
      response(200),
    );
    const result = await transport.send(putRequest);

    expect(result.status).toBe(200);
    expect(state.calls).toHaveLength(2);
    const [first, second] = state.calls;
    expect(first).not.toHaveProperty("contentType");
    expect(first!.headers).toMatchObject({ "Content-Type": "application/octet-stream" });
    expect(second!.contentType).toBe("application/octet-stream");
    expect(second!.headers).not.toHaveProperty("Content-Type");
    expect(second!.headers).toMatchObject({
      "x-oss-forbid-overwrite": "true",
      Authorization: "OSS test-access-key:test-signature",
    });
    expect(second!.body).toBeInstanceOf(ArrayBuffer);

    // The working mode is remembered for later body requests on this transport.
    state.responses.push(response(200));
    await transport.send(putRequest);
    expect(state.calls).toHaveLength(3);
    expect(state.calls[2]!.contentType).toBe("application/octet-stream");
    expect(state.calls[2]!.headers).not.toHaveProperty("Content-Type");
  });

  it("does not retry other 403 errors", async () => {
    const transport = new ObsidianHttpTransport();
    state.responses.push(response(403, "<Error><Code>AccessDenied</Code></Error>"));
    const result = await transport.send(putRequest);
    expect(result.status).toBe(403);
    expect(state.calls).toHaveLength(1);
  });

  it("retries DNS resolution failures on PUT", async () => {
    const transport = new ObsidianHttpTransport([0, 0]);
    state.responses.push(
      new Error('Request Failed. UnknownHostException Unable to resolve host "example-bucket.oss-cn-guangzhou.aliyuncs.com": No address associated with hostname'),
      response(200),
    );
    const result = await transport.send(putRequest);
    expect(result.status).toBe(200);
    expect(state.calls).toHaveLength(2);
  });

  it("reports the underlying error after retries are exhausted", async () => {
    const transport = new ObsidianHttpTransport([0]);
    state.responses.push(
      new Error("Request Failed. UnknownHostException Unable to resolve host"),
      new Error("Request Failed. UnknownHostException Unable to resolve host"),
    );
    await expect(transport.send(putRequest)).rejects.toMatchObject({
      code: "OSS_NETWORK",
      message: expect.stringContaining("UnknownHostException"),
    });
    expect(state.calls).toHaveLength(2);
  });

  it("does not retry a generic network failure for PUT", async () => {
    const transport = new ObsidianHttpTransport([0, 0]);
    state.responses.push(new Error("Request Failed. Example non-DNS failure"));
    await expect(transport.send(putRequest)).rejects.toMatchObject({ code: "OSS_NETWORK" });
    expect(state.calls).toHaveLength(1);
  });
});
