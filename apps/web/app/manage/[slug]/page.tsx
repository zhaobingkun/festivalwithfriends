import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ShareTools } from "../../../components/share-tools";
import { formatDate, type OwnerCalendar } from "../../../lib/catalog";
import { siteApi } from "../../../lib/server-api";
import { LocalPaymentPanel } from "./local-payment-panel";
import { OwnerEditor } from "./owner-editor";
import { OwnerGifts } from "./owner-gifts";
import { PaymentPanel } from "./payment-panel";
import { RotationForm } from "./rotation-form";

export function generateMetadata(): Metadata {
  const env = getCloudflareContext().env as { APP_ENV?: string; LOCAL_PAYMENT_DEMO?: boolean; PAYMENTS_ENABLED?: boolean };
  const allowsManagePost = (env.APP_ENV === "development" && env.LOCAL_PAYMENT_DEMO === true) || env.PAYMENTS_ENABLED === true;
  return { title: "Manage Your Calendar", robots: { index: false, follow: false }, referrer: allowsManagePost ? "same-origin" : "no-referrer" };
}

export default async function ManagePage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const response = await siteApi(`/api/v1/manage/${encodeURIComponent(slug)}`, undefined, { cookies: true });
  if (response.status === 404) notFound();
  if (response.status === 401) return <main className="shell interior" id="main-content">
    <div className="interior-heading"><h1>Open your calendar</h1><p>Use your private recovery link to manage this calendar.</p></div>
    <Link className="button button-primary" href="/recover">Recover calendar</Link>
  </main>;
  if (!response.ok) throw new Error("The calendar could not be loaded.");
  const { data: { calendar, slots, themes, testOffers, testOrders, payments } }: { data: OwnerCalendar } = await response.json();
  const query = await searchParams;
  const checkoutState = typeof query.checkout === "string" ? query.checkout : undefined;

  const origin = (await headers()).get("x-festival-origin");

  return <main id="main-content" className="shell interior shared-calendar">
    <div className="interior-heading">
      <p className="overline">Your management view</p>
      <h1>{calendar.title}</h1>
      <p>{formatDate(calendar.dates.startDate)} – {formatDate(calendar.dates.endDate)} · {calendar.timezone.replaceAll("_", " ")}</p>
      {calendar.description && <p className="private-description">{calendar.description}</p>}
    </div>
    <div className="owner-layout">
      <OwnerGifts slug={calendar.slug} slots={slots} />
      <OwnerEditor calendar={calendar} themes={themes} />
    </div>
    {testOrders && <LocalPaymentPanel slug={calendar.slug} testOffers={testOffers} testOrders={testOrders}
      failed={query["test-order-error"] === "1"} />}
    {payments && <PaymentPanel slug={calendar.slug} payments={payments} checkoutState={checkoutState} />}
    {origin && <ShareTools slug={calendar.slug} url={`${origin}/c/${calendar.slug}`} />}
    <div className="shared-footer"><Link className="button button-secondary" href={`/c/${calendar.slug}`}>Open public calendar</Link></div>
    <RotationForm slug={calendar.slug} />
  </main>;
}
