import { getCloudflareContext } from "@opennextjs/cloudflare";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import type { SiteConfig } from "./catalog";

type ApiBinding = { route(request: Request, site: { hostname: string; siteKey: string }): Promise<Response> };

export async function siteApi(path: string, init?: RequestInit, options: { cookies?: boolean } = {}) {
  const request = await headers();
  const origin = request.get("x-festival-origin");
  const hostname = request.get("x-festival-hostname");
  const siteKey = request.get("x-festival-site-key");
  if (!origin || !hostname || !siteKey || !path.startsWith("/api/v1/")) {
    throw new Error("Trusted site context is unavailable.");
  }
  const api = (getCloudflareContext().env as unknown as { API: ApiBinding }).API;
  const forward = new Headers(init?.headers);
  if (options.cookies) {
    const store = await cookies();
    const sessionCookies = store.getAll().filter(({ name, value }) =>
      /^__Host-ff_(?:visitor|manage_[a-zA-Z0-9_-]+)$/.test(name) && /^[a-zA-Z0-9_-]+$/.test(value));
    if (sessionCookies.length) {
      forward.set("Cookie", sessionCookies.map(({ name, value }) => `${name}=${value}`).join("; "));
    }
  }
  if (init?.method === "POST") {
    const requestOrigin = request.get("origin");
    if (requestOrigin) forward.set("Origin", requestOrigin);
    const fetchSite = request.get("Sec-Fetch-Site");
    if (fetchSite) forward.set("Sec-Fetch-Site", fetchSite);
    const ip = request.get("CF-Connecting-IP");
    if (ip) forward.set("CF-Connecting-IP", ip);
  }
  return api.route(new Request(new URL(path, origin), { ...init, headers: forward }), { hostname, siteKey });
}

export const getSiteConfig = cache(async (): Promise<SiteConfig> => {
  const response = await siteApi("/api/v1/site/config");
  if (!response.ok) throw new Error("The festival catalog is unavailable.");
  const { data }: { data: SiteConfig } = await response.json();
  return data;
});
