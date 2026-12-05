import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createCreemSandbox, inspectCreemTestEvent } from "../packages/monetization/src/creem-sandbox";
import { verifyPaymentSignature } from "../packages/monetization/src/payment-signature";

const api = "https://test-api.creem.io/v1";
const apiKey = "local-test-sample-key";
const reference = "local-creem-fixture";
const checkoutId = "ch_LocalSample";
const offer = { productId: "prod_LocalSample", priceMinor: 299, currency: "USD" };
const product = { id: offer.productId, mode: "test", object: "product", status: "active",
  price: offer.priceMinor, currency: offer.currency, billing_type: "onetime" };
const checkout = { id: checkoutId, mode: "test", object: "checkout", status: "pending",
  product: offer.productId, request_id: reference, checkout_url: `https://checkout.creem.io/${checkoutId}` };
const receipt = { id: "ord_LocalSample", mode: "test", object: "order", type: "onetime", status: "paid",
  product: offer.productId, amount: offer.priceMinor, currency: offer.currency, amount_paid: 323, amount_due: 323, tax_amount: 24 };

function fake(...responses: unknown[]) {
  return vi.fn<typeof fetch>().mockImplementation(async () => Response.json(responses.shift()));
}

describe("Creem Test Mode REST contract", () => {
  it("looks up the scoped product, checks the price, and emits a one-unit test checkout without private calendar data", async () => {
    const fetch = fake(product, checkout);
    const client = createCreemSandbox(apiKey, fetch);
    await expect(client.startCheckout(offer, reference)).resolves.toEqual({
      checkoutId, reference, checkoutUrl: checkout.checkout_url,
    });
    expect(fetch.mock.calls.map(([url, init]) => [String(url), init?.method, init?.redirect])).toEqual([
      [`${api}/products/${offer.productId}`, "GET", "error"], [`${api}/checkouts`, "POST", "error"],
    ]);
    for (const [, init] of fetch.mock.calls) expect(new Headers(init?.headers).get("x-api-key")).toBe(apiKey);
    expect(JSON.parse(fetch.mock.calls[1][1]?.body as string)).toEqual({
      product_id: offer.productId, units: 1, request_id: reference,
    });
  });

  it.each([{ mode: "prod" }, { status: "archived" }, { billing_type: "recurring" },
    { price: 399 }, { currency: "EUR" }, { id: "prod_Other" }])("rejects product mismatch %j before checkout", async (fields) => {
    const fetch = fake({ ...product, ...fields });
    await expect(createCreemSandbox(apiKey, fetch).startCheckout(offer, reference)).rejects.toThrow("match the expected");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([{ checkout_url: "https://checkout.creem.io.attacker.test/ch_LocalSample" },
    { checkout_url: `https://buyer@checkout.creem.io/${checkoutId}` }, { request_id: "other-reference" },
    { mode: "prod" }, { product: "prod_Other" }, { units: 2 }])("rejects unexpected checkout %j", async (fields) => {
    await expect(createCreemSandbox(apiKey, fake(product, { ...checkout, ...fields })).startCheckout(offer, reference))
      .rejects.toThrow(/unexpected|does not match/i);
  });

  it("reports a pending checkout without a paid receipt, and distinguishes the product amount from tax-inclusive payment", async () => {
    const fetch = fake(checkout, { ...checkout, product, status: "completed", order: { ...receipt, customer: "cust_hidden" } });
    const client = createCreemSandbox(apiKey, fetch);
    await expect(client.inspectCheckout(offer, checkoutId, reference)).resolves.toEqual({ checkoutId, status: "pending" });
    await expect(client.inspectCheckout(offer, checkoutId, reference)).resolves.toEqual({
      checkoutId, status: "completed", providerOrderId: receipt.id, priceMinor: 299, chargedMinor: 323, currency: "USD",
    });
    expect(String(fetch.mock.calls[0][0])).toBe(`${api}/checkouts?checkout_id=${checkoutId}`);
  });

  it.each([{ amount: 199 }, { amount_paid: 0 }, { amount_paid: 320 }, { product: "prod_Other" },
    { currency: "CAD" }, { fx_currency: "CAD" }, { type: "recurring" }, { status: "pending" },
    { discount_amount: 2 }, { tax_amount: 0 }, { mode: "prod" }])("rejects unsupported or inconsistent receipt %j", async (fields) => {
    const fetch = fake({ ...checkout, status: "completed", order: { ...receipt, ...fields } });
    await expect(createCreemSandbox(apiKey, fetch).inspectCheckout(offer, checkoutId, reference)).rejects.toThrow(/order/i);
  });

  it("rejects untrusted path input and keeps external error bodies out of diagnostics", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response("private vendor detail", { status: 403 }));
    const client = createCreemSandbox(apiKey, fetch);
    await expect(client.checkProduct({ ...offer, productId: "../private" })).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
    await expect(client.checkProduct(offer)).rejects.toThrow(/^Creem Test Mode API returned HTTP 403\.$/);
  });

  it("validates original webhook bytes and extracts only the matching paid test checkout", async () => {
    const secret = "fixture-only-webhook-secret";
    const event = { id: "evt_test", eventType: "checkout.completed",
      object: { ...checkout, status: "completed", order: receipt, customer: { name: "示例" } } };
    const raw = JSON.stringify(event, null, 2);
    const bytes = (text: string) => Uint8Array.from(new TextEncoder().encode(text)).buffer;
    const body = bytes(raw);
    const signature = createHmac("sha256", secret).update(raw).digest("hex");
    expect(await verifyPaymentSignature(body, signature, secret)).toBe(true);
    expect(await verifyPaymentSignature(bytes(JSON.stringify(event)), signature, secret)).toBe(false);
    expect(inspectCreemTestEvent(JSON.parse(raw), offer, checkoutId, reference)).toEqual({
      eventId: event.id, checkoutId, status: "completed", providerOrderId: receipt.id,
      priceMinor: 299, chargedMinor: 323, currency: "USD",
    });
    expect(inspectCreemTestEvent(event, offer, checkoutId, "another-reference")).toBeUndefined();
    expect(() => inspectCreemTestEvent(event, offer, "ch_other", reference)).toThrow(/match/);
    expect(() => inspectCreemTestEvent({ ...event, object: { ...event.object, mode: "prod" } }, offer, checkoutId, reference))
      .toThrow(/test checkout/);
  });
});
