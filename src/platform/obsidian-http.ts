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

  async send(request: HttpRequest): Promise<HttpResponse> {
    try {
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
    } catch (error) {
      if (error instanceof SnapVaultError) throw error;
      const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      throw new SnapVaultError(
        "OSS_NETWORK",
        `无法连接阿里云 OSS（${request.method}）。请检查网络和 Endpoint。${detail ? ` 错误：${detail.slice(0, 300)}` : ""}`,
        { cause: error },
      );
    }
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
