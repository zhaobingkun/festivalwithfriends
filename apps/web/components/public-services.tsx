import { getPublication } from "../lib/publication";
import { siteApi } from "../lib/server-api";
import { AdPlacement } from "./ad-placement";
import { AnalyticsConsent } from "./analytics-consent";

export async function PublicServices({ path }: { path: string }) {
  const site = await getPublication();
  if (!site.index || !site.origin) return null;
  const response = await siteApi(`/api/v1/site/advertising?path=${encodeURIComponent(path)}`).catch(() => undefined);
  const reply: { data: { publisherId: string; slot: string } | null } | undefined =
    response?.ok ? await response.json().catch(() => undefined) : undefined;
  return <>
    {reply?.data && <AdPlacement {...reply.data} />}
    {site.measurementId && <aside className="public-services" aria-label="Analytics preferences">
      <AnalyticsConsent measurementId={site.measurementId} pageLocation={new URL(path, site.origin).href} pageTitle={site.name} />
    </aside>}
  </>;
}
