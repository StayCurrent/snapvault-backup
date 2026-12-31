import { requestUrl } from "obsidian";
import { toArrayBuffer } from "../core/codec";
import { SnapVaultError } from "../core/errors";
import { headerValue, type HttpRequest, type HttpResponse, type HttpTransport } from "../targets/http";

/**
 * Uses Obsidian's requestUrl so requests follow the host application's networking
 * behavior rather than relying on renderer CORS. Works on desktop and mobile.
 * Passing contentType explicitly keeps the wire header aligned with the signed
 * header on Android, where the native bridge handles request headers itself.
 */
export class ObsidianHttpTransport implements HttpTransport {
  async send(request: HttpRequest): Promise<HttpResponse> {
    try {
      const contentType = headerValue(request.headers, "content-type");
      const response = await requestUrl({
        url: request.url,
        method: request.method,
        headers: request.headers,
        ...(contentType ? { contentType } : {}),
        ...(request.body ? { body: toArrayBuffer(request.body) } : {}),
        throw: false,
      });
      return {
        status: response.status,
        headers: response.headers,
        body: new Uint8Array(response.arrayBuffer),
      };
    } catch (error) {
      throw new SnapVaultError("OSS_NETWORK", "无法连接阿里云 OSS，请检查网络和 Endpoint。", { cause: error });
    }
  }
}
