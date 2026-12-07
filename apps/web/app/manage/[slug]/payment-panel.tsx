import { getCloudflareContext } from "@opennextjs/cloudflare";
import { redirect } from "next/navigation";
import { formRequestKey, submitApi } from "../../../lib/action-support";
import type { OwnerCalendar } from "../../../lib/catalog";
import { PaymentSubmit } from "./payment-submit";

function safeCheckoutDestination(checkoutUrl: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(checkoutUrl);
  } catch {
    return undefined;
  }
  if (parsed.username || parsed.password) return undefined;
  if (parsed.origin === "https://pancake.waffo.ai" || parsed.origin === "https://checkout.waffo.ai") {
    return parsed.href;
  }
  const env = getCloudflareContext().env as { APP_ENV?: string; WAFFO_CHECKOUT_ORIGIN?: string };
  if (env.APP_ENV === "development" && env.WAFFO_CHECKOUT_ORIGIN) {
    try {
      if (parsed.origin === new URL(env.WAFFO_CHECKOUT_ORIGIN).origin) return parsed.href;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

async function startCheckout(slug: string, themeId: string, seed: string) {
  "use server";
  const input = { slug, themeId };
  const page = `/manage/${encodeURIComponent(slug)}`;
  const response = await submitApi("/api/v1/orders", input, await formRequestKey(seed, input));
  if (!response.ok) redirect(`${page}?checkout=error#payments`);
  const payload = await response.json().catch(() => undefined) as { data?: { checkoutUrl?: string } } | undefined;
  const destination = payload?.data?.checkoutUrl ? safeCheckoutDestination(payload.data.checkoutUrl) : undefined;
  if (destination) redirect(destination);
  redirect(`${page}#payments`);
}

function money(priceMinor: number, currency: string) {
  const format = new Intl.NumberFormat("en-US", { style: "currency", currency });
  return format.format(priceMinor / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2));
}

function statusLabel(status: string) {
  switch (status) {
    case "paid": return "Unlocked";
    case "pending": return "Pending payment";
    case "cancelled": return "Cancelled";
    case "refunded": return "Refunded";
    case "disputed": return "Disputed";
    default: return status;
  }
}

export function PaymentPanel({ slug, payments, checkoutState }: {
  slug: string;
  payments: NonNullable<OwnerCalendar["payments"]>;
  checkoutState?: string;
}) {
  const { mode, offers, orders } = payments;
  const hasPending = orders.some(({ status }) => status === "pending");
  const hasPaid = orders.some(({ status }) => status === "paid");
  if (!offers.length && !orders.length && !checkoutState) return null;

  return <section className="create-panel owner-settings payment-panel" id="payments" aria-labelledby="payment-panel-title">
    <h2 id="payment-panel-title">Premium themes</h2>
    <p>
      {mode === "test"
        ? "Sandbox test checkout is active. Orders here use Waffo Test Mode and do not charge real money."
        : "Unlock optional themes for this calendar with a one-time payment handled by Waffo Pancake."}
    </p>
    {checkoutState === "success" && (
      <p className="payment-notice" role="status">
        {hasPending
          ? "Payment submitted. Waiting for confirmation — refresh status in a moment to apply your unlocked theme."
          : hasPaid
            ? "Payment confirmed. Select your unlocked theme in the Theme menu above."
            : "Returned from checkout. Refresh status if your payment is still finalizing."}
      </p>
    )}
    {checkoutState === "cancel" && (
      <p className="payment-notice" role="status">Checkout was cancelled. No charge was made.</p>
    )}
    {checkoutState === "error" && (
      <p className="form-error" role="alert">Checkout could not be started right now. Please try again shortly.</p>
    )}
    {offers.length > 0 && (
      <div className="payment-offers">
        {offers.map((offer) => (
          <form key={offer.theme} className="payment-offer" aria-label={`Unlock ${offer.name}`}
            action={startCheckout.bind(null, slug, offer.theme, crypto.randomUUID())}>
            <div className="payment-offer-copy">
              <h3>{offer.name}</h3>
              {offer.description && <p>{offer.description}</p>}
            </div>
            <PaymentSubmit label={`Unlock ${offer.name} (${money(offer.priceMinor, offer.currency)})`} />
          </form>
        ))}
      </div>
    )}
    {orders.length > 0 && (
      <ul className="payment-orders">
        {orders.map((order) => (
          <li key={order.id} className="payment-order">
            <div>
              <strong>{order.themeName}</strong> · {money(order.chargedMinor ?? order.priceMinor, order.currency)} · {statusLabel(order.status)}
              <div className="payment-order-id">Order <code>{order.id}</code></div>
            </div>
            {order.status === "pending" && order.checkoutUrl && (
              <a className="button button-primary" href={order.checkoutUrl} rel="noopener noreferrer">
                Continue to checkout
              </a>
            )}
          </li>
        ))}
      </ul>
    )}
    {hasPending && (
      <form method="get" action={`/manage/${encodeURIComponent(slug)}#payments`}>
        <button type="submit" className="button button-secondary">Refresh payment status</button>
      </form>
    )}
  </section>;
}
