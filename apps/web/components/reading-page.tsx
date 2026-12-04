import type { ReactNode } from "react";
import { getPublication, JsonLd } from "../lib/publication";

export async function ReadingPage({ title, lead, path, children }: {
  title: string; lead: string; path: string; children: ReactNode;
}) {
  const site = await getPublication();
  return <main id="main-content" className="shell interior reading-page">
    {site.origin && <JsonLd value={{
      "@context": "https://schema.org", "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: site.origin + "/" },
        { "@type": "ListItem", position: 2, name: title, item: new URL(path, site.origin).href },
      ],
    }} />}
    <header className="interior-heading">
      <h1>{title}</h1>
      <p>{lead}</p>
    </header>
    {children}
  </main>;
}
