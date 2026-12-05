import { redirect } from "next/navigation";
import { formRequestKey, submitApi } from "../../../lib/action-support";
import type { OwnerCalendar } from "../../../lib/catalog";
import { LocalPaymentSubmit } from "./local-payment-submit";

async function createOrder(slug: string, themeId: string, seed: string) {
  "use server";
  const input = { slug, themeId };
  const response = await submitApi("/api/v1/orders", input, await formRequestKey(seed, input));
  const page = `/manage/${encodeURIComponent(slug)}`;
  redirect(`${page}${response.ok ? "" : "?test-order-error=1"}#local-payments`);
}

function money(priceMinor: number, currency: string) {
  const format = new Intl.NumberFormat("en-US", { style: "currency", currency });
  return format.format(priceMinor / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2));
}

export function LocalPaymentPanel({ slug, testOffers = [], testOrders = [], failed }:
  Pick<OwnerCalendar, "testOffers" | "testOrders"> & { slug: string; failed: boolean }) {
  if (!testOffers.length && !testOrders.length && !failed) return null;
  return <section className="create-panel owner-settings" id="local-payments" aria-labelledby="local-payment-title">
    <h2 id="local-payment-title">Test theme purchases</h2>
    <p>Orders here use simulated payments. No money is charged.</p>
    {failed && <p className="form-error" role="alert">The test order could not be created. Check the offers and orders below.</p>}
    {testOffers.map((offer) => <form key={offer.theme} aria-label={`Test purchase for ${offer.name}`}
      action={createOrder.bind(null, slug, offer.theme, crypto.randomUUID())}>
      <LocalPaymentSubmit label={`Create test order for ${offer.name} (${money(offer.priceMinor, offer.currency)})`} />
    </form>)}
    {testOrders.length > 0 && <ul>
      {testOrders.map((order) => <li key={order.id}>
        {money(order.priceMinor, order.currency)} · {order.status} · <code>{order.id}</code>
      </li>)}
    </ul>}
    {testOrders.some(({ status }) => status === "pending") && <form method="get" action={`/manage/${encodeURIComponent(slug)}#local-payments`}>
      <button type="submit" className="button button-secondary">Refresh test orders</button>
    </form>}
  </section>;
}
