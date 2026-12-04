import { siteApi } from "../../lib/server-api";

export async function GET() {
  const configured = await siteApi("/api/v1/site/ads.txt");
  const headers = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" };
  if (!configured.ok) return new Response("Ads.txt is unavailable.\n", { status: configured.status, headers });
  return new Response(await configured.text(), { headers });
}
