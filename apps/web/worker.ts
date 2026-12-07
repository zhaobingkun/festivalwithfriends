// @ts-expect-error OpenNext generates the Worker without declarations during build.
import nextWorker from "./.open-next/worker.js";
import devSites from "../../configs/sites/development.json";
import { protectedHeaders } from "../../packages/shared/src/response-security";
import {
  acceptsWrite, isApiPath, isLocalPaymentWebhook, isPaymentWebhookPath, resolveSite, type SiteHosts, type TrustedSite,
} from "../../packages/shared/src/routing";
import { opaqueToken, validVisitor, visitorCookie, visitorCookieLifetime } from "../../packages/shared/src/visitor";
import { allowsNativePost, documentPolicy, newNonce } from "./response-security";

type WebEnv = {
  APP_ENV: string;
  LOCAL_PAYMENT_DEMO?: boolean;
  PAYMENTS_ENABLED?: boolean;
  WAFFO_CHECKOUT_ORIGIN?: string;
  SITE_HOSTS?: SiteHosts;
  REDIRECT_HOSTS?: Record<string, string>;
  API: { route(request: Request, trustedSite: TrustedSite): Promise<Response> };
};

const developmentHosts = Object.fromEntries(
  devSites.flatMap(({ siteKey, hostnames }) => hostnames.map((hostname) => [hostname, siteKey])),
);

function rejected(status: number, code: string, message: string) {
  const requestId = crypto.randomUUID();
  return Response.json({ error: { code, message, requestId } }, {
    status, headers: { ...protectedHeaders, "X-Request-Id": requestId },
  });
}

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    const allowedHosts = env.APP_ENV === "development" ? developmentHosts : env.SITE_HOSTS ?? {};
    const requestHost = url.hostname.toLowerCase();
    const redirectTarget = env.REDIRECT_HOSTS && Object.hasOwn(env.REDIRECT_HOSTS, requestHost)
      ? env.REDIRECT_HOSTS[requestHost]?.toLowerCase() : undefined;
    if (redirectTarget && redirectTarget !== requestHost && Object.hasOwn(allowedHosts, redirectTarget)) {
      const destination = new URL(url.pathname + url.search, `https://${redirectTarget}`);
      return new Response(null, {
        status: request.method === "GET" || request.method === "HEAD" ? 301 : 308,
        headers: {
          Location: destination.href,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "public, max-age=3600",
          ...(url.protocol === "https:" ? { "Strict-Transport-Security": "max-age=300" } : {}),
        },
      });
    }
    const site = resolveSite(url, allowedHosts);
    if (!site) {
      return new Response("Not Found", { status: 404, headers: protectedHeaders });
    }

    const paymentDemo = env.APP_ENV === "development" && env.LOCAL_PAYMENT_DEMO === true;
    const paymentsEnabled = env.PAYMENTS_ENABLED === true;
    const paymentWebhook = (paymentDemo && isLocalPaymentWebhook(request, env.APP_ENV)) ||
      (paymentsEnabled && isPaymentWebhookPath(request));
    if (!paymentWebhook && !acceptsWrite(request, url)) {
      return rejected(403, "FORBIDDEN", "This request must originate from the current site.");
    }
    if (isApiPath(url.pathname)) {
      try {
        return await env.API.route(request, site);
      } catch {
        return rejected(503, "SERVICE_UNAVAILABLE", "Please try again shortly.");
      }
    }

    const production = env.APP_ENV === "production";
    const nonce = newNonce();
    const csp = documentPolicy(nonce, url.pathname, production, {
      paymentsEnabled,
      paymentCheckoutOrigin: env.APP_ENV === "development" ? env.WAFFO_CHECKOUT_ORIGIN : undefined,
    });
    const headers = new Headers(request.headers);
    headers.delete("forwarded");
    headers.delete("x-forwarded-for");
    headers.set("x-forwarded-host", url.host);
    headers.set("x-forwarded-proto", url.protocol.slice(0, -1));
    headers.set("x-festival-origin", url.origin);
    headers.set("x-festival-hostname", site.hostname);
    headers.set("x-festival-site-key", site.siteKey);
    headers.set("x-festival-pathname", url.pathname);
    headers.set("Content-Security-Policy", csp);
    headers.set("x-nonce", nonce);

    const result: Response = await nextWorker.fetch(new Request(request, { headers }), env, context);
    const privatePage = /^\/(?:c|create|manage|recover)(?:\/|$)/.test(url.pathname);
    const document = result.headers.get("Content-Type")?.startsWith("text/html");
    const responseHeaders = new Headers(result.headers);
    responseHeaders.set("X-Content-Type-Options", "nosniff");
    if (env.APP_ENV !== "development" && url.protocol === "https:") {
      responseHeaders.set("Strict-Transport-Security", "max-age=300");
    }
    if (document || privatePage || result.status >= 400) {
      // Nonced documents and private RSC payloads must never be reused by shared caches.
      responseHeaders.set("Cache-Control", "private, no-store");
      responseHeaders.set("Content-Security-Policy", result.status < 400 ? csp : documentPolicy(nonce, "", false));
      responseHeaders.set("X-Frame-Options", "DENY");
      responseHeaders.set("Cross-Origin-Resource-Policy", "same-origin");
      responseHeaders.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
      responseHeaders.set("Permissions-Policy", "camera=(), geolocation=(), microphone=(), web-share=(self)");
      const nativeSubmission = allowsNativePost(url.pathname) ||
        ((paymentDemo || paymentsEnabled) && /^\/manage\/[^/]+$/.test(url.pathname));
      responseHeaders.set("Referrer-Policy", nativeSubmission ? "same-origin" : "no-referrer");
      if (privatePage || !production || result.status >= 400) responseHeaders.set("X-Robots-Tag", "noindex");
    }
    // Establish the visitor ID before a guest can submit from multiple gift tabs.
    if (document && result.ok && request.method === "GET" &&
        (allowsNativePost(url.pathname) || /^\/c\/[^/]+$/.test(url.pathname))) {
      const stored = request.headers.get("Cookie")?.split(";").map((part) => part.trim())
        .find((part) => part.startsWith(`${visitorCookie}=`))?.slice(visitorCookie.length + 1);
      if (!validVisitor(stored)) responseHeaders.append("Set-Cookie",
        `${visitorCookie}=${opaqueToken(16)}; Max-Age=${visitorCookieLifetime}; Path=/; Secure; HttpOnly; SameSite=Lax`);
    }

    return new Response(result.body, { status: result.status, statusText: result.statusText, headers: responseHeaders });
  },
} satisfies ExportedHandler<WebEnv>;
