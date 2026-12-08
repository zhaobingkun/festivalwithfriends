import { createHash, timingSafeEqual } from "node:crypto";
import { protectedHeaders } from "../../packages/shared/src/response-security";
import { isPaymentWebhookPath, resolveSite } from "../../packages/shared/src/routing";
import webWorker from "./worker";

type StagingEnv = Parameters<typeof webWorker.fetch>[1] & {
  STAGING_ACCESS_HASH?: string;
};

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    if (url.protocol !== "https:" || env.APP_ENV !== "staging" || !resolveSite(url, env.SITE_HOSTS ?? {})) {
      return new Response("Not Found", { status: 404, headers: protectedHeaders });
    }

    const signedWebhook = env.PAYMENTS_ENABLED === true && isPaymentWebhookPath(request);
    if (!signedWebhook) {
      const hash = env.STAGING_ACCESS_HASH;
      if (!hash || !/^[a-f0-9]{64}$/.test(hash)) {
        return new Response("Staging access is unavailable.", { status: 503, headers: protectedHeaders });
      }

      const authorization = request.headers.get("Authorization") ?? "";
      const actual = createHash("sha256").update(authorization).digest();
      if (!timingSafeEqual(actual, Buffer.from(hash, "hex"))) {
        return new Response("Staging authentication required.", {
          status: 401,
          headers: { ...protectedHeaders, "WWW-Authenticate": 'Basic realm="Festival With Friends staging"' },
        });
      }
    }

    const requestHeaders = new Headers(request.headers);
    requestHeaders.delete("Authorization");
    const response = await webWorker.fetch(new Request(request, { headers: requestHeaders }), env, context);
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "private, no-store");
    headers.set("X-Robots-Tag", "noindex");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  },
} satisfies ExportedHandler<StagingEnv>;
