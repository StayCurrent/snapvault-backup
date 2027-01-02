import { requestUrl, type RequestUrlParam, type RequestUrlResponse } from "obsidian";
import { toArrayBuffer } from "../core/codec";
import { SnapVaultError } from "../core/errors";
import type { HttpRequest, HttpResponse, HttpTransport } from "../targets/http";

function findContentType(headers: Record<string, string>): { name: string; value: string } | undefined {
  for (const name of Object.keys(headers)) {
    if (name.toLowerCase() === "content-type") {
      const value = headers[name];
      return typeof value === "string" ? { name, value } : undefined;
    }
  }
  return undefined;
}

function isSignatureMismatch(response: RequestUrlResponse): boolean {
  if (response.status !== 403) return false;
  try {
    return new TextDecoder().decode(response.arrayBuffer).includes("SignatureDoesNotMatch");
  } catch {
    return false;
  }
}

function isRetryableNetworkError(error: unknown, method: string): boolean {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  if (/UnknownHostException|Unable to resolve host|No address associated with hostname|ENOTFOUND|EAI_AGAIN|ERR_NAME_NOT_RESOLVED|Name or service not known/i.test(message)) {
    return true;
  }
  return method.toUpperCase() === "GET" || method.toUpperCase() === "HEAD";
}

const wait = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

/**
 * Uses Obsidian's requestUrl so requests follow the host application's networking
 * behavior rather than relying on renderer CORS. Works on desktop and mobile.
 *
 * Mobile bridges differ in whether a body's Content-Type must travel in
 * `headers` or in the separate `contentType` option. Sending it in both places
 * can duplicate or normalize the header after OSS V1 signing. Start with
 * headers-only (the shape SnapVault Sync uses), and if OSS reports
 * SignatureDoesNotMatch for a body request, retry with the content type passed
 * through the dedicated option while removing the duplicate header. Remember
 * the mode that worked for the lifetime of the transport.
 */
export class ObsidianHttpTransport implements HttpTransport {
  private contentTypeAsParameter = false;

  constructor(private readonly retryDelaysMs: number[] = [800, 2000, 4000]) {}

  async send(request: HttpRequest): Promise<HttpResponse> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.retryDelaysMs.length; attempt += 1) {
      try {
        return await this.sendOnce(request);
      } catch (error) {
        if (error instanceof SnapVaultError) throw error;
        lastError = error;
        if (attempt >= this.retryDelaysMs.length || !isRetryableNetworkError(error, request.method)) break;
        await wait(this.retryDelaysMs[attempt] ?? 0);
      }
    }
    const detail = lastError instanceof Error ? `${lastError.name}: ${lastError.message}` : String(lastError);
    throw new SnapVaultError(
      "OSS_NETWORK",
      `无法连接阿里云 OSS（${request.method}）。请检查网络和 Endpoint。${detail ? ` 错误：${detail.slice(0, 300)}` : ""}`,
      { cause: lastError },
    );
  }

  private async sendOnce(request: HttpRequest): Promise<HttpResponse> {
    const contentType = findContentType(request.headers);
    const parameterMode = this.contentTypeAsParameter && Boolean(request.body && contentType);
    const first = await requestUrl(this.toParams(request, parameterMode ? contentType : undefined));
    if (!request.body || !contentType) return this.toResponse(first);

    if (parameterMode && isSignatureMismatch(first)) {
      const fallback = await requestUrl(this.toParams(request, undefined));
      if (!isSignatureMismatch(fallback)) this.contentTypeAsParameter = false;
      return this.toResponse(fallback);
    }
    if (!parameterMode && isSignatureMismatch(first)) {
      const fallback = await requestUrl(this.toParams(request, contentType));
      if (!isSignatureMismatch(fallback)) this.contentTypeAsParameter = true;
      return this.toResponse(fallback);
    }
    return this.toResponse(first);
  }

  private toParams(request: HttpRequest, contentTypeParameter?: { name: string; value: string }): RequestUrlParam {
    const headers = { ...request.headers };
    if (contentTypeParameter) {
      for (const name of Object.keys(headers)) {
        if (name.toLowerCase() === "content-type") delete headers[name];
      }
    }
    return {
      url: request.url,
      method: request.method,
      headers,
      ...(contentTypeParameter ? { contentType: contentTypeParameter.value } : {}),
      ...(request.body ? { body: toArrayBuffer(request.body) } : {}),
      throw: false,
    };
  }

  private toResponse(response: RequestUrlResponse): HttpResponse {
    return {
      status: response.status,
      headers: response.headers,
      body: new Uint8Array(response.arrayBuffer),
    };
  }
}
