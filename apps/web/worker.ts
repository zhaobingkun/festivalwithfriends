// @ts-expect-error OpenNext generates the Worker without declarations during build.
import nextWorker from "./.open-next/worker.js";
import devSites from "../../configs/sites/development.json";
import { isApiPath, resolveSite, type SiteHosts, type TrustedSite } from "../../packages/shared/src/routing";

type WebEnv = {
  APP_ENV: string;
  SITE_HOSTS?: SiteHosts;
  API: { route(request: Request, trustedSite: TrustedSite): Promise<Response> };
};

const developmentHosts = Object.fromEntries(
  devSites.flatMap(({ siteKey, hostnames }) => hostnames.map((hostname) => [hostname, siteKey])),
);

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    const allowedHosts = env.APP_ENV === "development" ? developmentHosts : env.SITE_HOSTS ?? {};
    const site = resolveSite(url, allowedHosts);
    if (!site) {
      return new Response("Not Found", {
        status: 404,
        headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
      });
    }

    if (isApiPath(url.pathname)) {
      try {
        return await env.API.route(request, site);
      } catch {
        return Response.json({
          error: { code: "SERVICE_UNAVAILABLE", message: "Please try again shortly.", requestId: crypto.randomUUID() },
        }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
      }
    }

    const headers = new Headers(request.headers);
    headers.delete("forwarded");
    headers.set("x-forwarded-host", url.host);
    headers.set("x-forwarded-proto", url.protocol.slice(0, -1));
    headers.set("x-festival-origin", url.origin);
    headers.set("x-festival-hostname", site.hostname);
    headers.set("x-festival-site-key", site.siteKey);

    const result: Response = await nextWorker.fetch(new Request(request, { headers }), env, context);
    const privatePage = /^\/(?:c|create|manage|recover)(?:\/|$)/.test(url.pathname);
    if (!privatePage && result.status < 400) {
      if (!result.headers.get("Content-Type")?.startsWith("text/html")) return result;
      const publicHeaders = new Headers(result.headers);
      publicHeaders.set("Referrer-Policy", "no-referrer");
      if (env.APP_ENV !== "production") publicHeaders.set("X-Robots-Tag", "noindex");
      return new Response(result.body, { status: result.status, statusText: result.statusText, headers: publicHeaders });
    }

    const privacy = new Headers(result.headers);
    privacy.set("Cache-Control", "private, no-store");
    privacy.set("X-Robots-Tag", "noindex");
    // Native form posts need an Origin header. Recovery keeps its dedicated privacy policy.
    const nativeForm = url.pathname === "/create" || /^\/c\/[^/]+\/gift\/[^/]+$/.test(url.pathname);
    privacy.set("Referrer-Policy", nativeForm ? "same-origin" : "no-referrer");
    return new Response(result.body, { status: result.status, statusText: result.statusText, headers: privacy });
  },
} satisfies ExportedHandler<WebEnv>;
