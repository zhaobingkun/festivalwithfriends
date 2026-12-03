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
    return nextWorker.fetch(new Request(request, { headers }), env, context);
  },
} satisfies ExportedHandler<WebEnv>;
