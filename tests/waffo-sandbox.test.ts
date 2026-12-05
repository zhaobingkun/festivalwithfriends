import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createWaffoSandbox, inspectWaffoTestPayment, verifyWaffoSignature } from "../packages/monetization/src/waffo-sandbox";

const offer = { storeSlug: "festival-test", storeId: "STO_Festival", productId: "PROD_Theme", currency: "USD" as const, priceMinor: 299 };
const product = { id: offer.productId, status: "active", prices: [{ currency: "USD", priceInfo: { amount: "2.9900" } }] };
const store = { id: offer.storeId, slug: offer.storeSlug, onetimeProducts: [product] };
const checkoutUrl = "https://pancake.waffo.ai/store/festival-test/checkout/CHK_Session";
const checkout = { sessionId: "CHK_Session", checkoutUrl };
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const key = keys.publicKey.export({ type: "spki", format: "pem" }).toString();
const payment = { id: "PAY_Example", mode: "test", storeId: offer.storeId, eventType: "order.completed",
  data: { orderId: "ORD_Example", orderStatus: "completed", paymentStatus: "succeeded", currency: "USD", amount: "3.23",
    chargedAmount: "3.23", listPrice: { subtotal: "2.99", total: "3.23" }, buyerName: "示例" },
};

function fake(...data: unknown[]) {
  return vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ data: data.shift() }));
}

function notification(value: unknown, time = Date.now()) {
  const body = Buffer.from(JSON.stringify(value, null, 2));
  const signed = sign("RSA-SHA256", Buffer.concat([Buffer.from(`${time}.`), body]), keys.privateKey).toString("base64");
  return { body, header: `t=${time},v1=${signed}` };
}

describe("Waffo Pancake test checkout", () => {
  it("checks the active one-time product and pins the checkout to the Test environment", async () => {
    const send = fake({ store }, checkout);
    await expect(createWaffoSandbox(offer, send).startCheckout()).resolves.toEqual(checkout);
    expect(send.mock.calls.map(([url]) => String(url))).toEqual([
      "https://api.waffo.ai/v1/graphql", "https://api.waffo.ai/v1/actions/checkout/create-session",
    ]);
    for (const [, request] of send.mock.calls) {
      expect(new Headers(request?.headers).get("X-Environment")).toBe("test");
      expect(new Headers(request?.headers).get("X-Store-Slug")).toBe(offer.storeSlug);
      expect(request?.redirect).toBe("error");
    }
    expect(JSON.parse(send.mock.calls[1][1]?.body as string)).toEqual({
      productId: offer.productId, productType: "onetime", currency: "USD", allowPromotionCodes: false,
    });
  });

  it.each([{ ...store, id: "STO_Other" }, { ...store, onetimeProducts: [] },
    { ...store, onetimeProducts: [{ ...product, prices: [{ currency: "USD", priceInfo: { amount: "2.991" } }] }] }])(
    "rejects an unexpected store or price before requesting a checkout", async (different) => {
      const send = fake({ store: different });
      await expect(createWaffoSandbox(offer, send).startCheckout()).rejects.toThrow(/product/);
      expect(send).toHaveBeenCalledTimes(1);
    },
  );

  it("rejects a checkout on an unrelated origin or for a different session", async () => {
    for (const url of [checkoutUrl.replace("waffo.ai", "waffo.ai.example.test"), checkoutUrl.replace("CHK_Session", "CHK_Other")]) {
      await expect(createWaffoSandbox(offer, fake({ store }, { ...checkout, checkoutUrl: url })).startCheckout()).rejects.toThrow(/address/);
    }
  });

  it("rejects GraphQL errors without exposing the provider's response body", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: { store }, errors: [{ message: "private" }] }));
    await expect(createWaffoSandbox(offer, send).checkProduct()).rejects.toThrow(/^Waffo rejected the test API request\.$/);
  });
});

describe("Waffo test notifications", () => {
  it("verifies exact bytes and returns a receipt without buyer details", () => {
    const { body, header } = notification(payment);
    expect(inspectWaffoTestPayment(body, header, key, offer, "ORD_Example")).toEqual({
      eventId: "PAY_Example", orderId: "ORD_Example", currency: "USD", subtotalMinor: 299, chargedMinor: 323,
    });
    expect(verifyWaffoSignature(Buffer.from(JSON.stringify(payment)), header, key)).toBe(false);
    expect(() => inspectWaffoTestPayment(body, header, key, offer, "ORD_Other")).toThrow(/expected completed/);
  });

  it("accepts an original signature on a retry and rejects expired and future signatures", () => {
    const now = Date.now();
    for (const [minutes, expected] of [[-31, true], [-46, false], [2, false]] as const) {
      const { body, header } = notification(payment, now + minutes * 60_000);
      expect(verifyWaffoSignature(body, header, key, now)).toBe(expected);
    }
  });

  it.each([{ ...payment, mode: "prod" }, { ...payment, storeId: "STO_Other" },
    { ...payment, data: { ...payment.data, paymentStatus: "failed" } },
    { ...payment, data: { ...payment.data, chargedAmount: "2.00" } }])("rejects a signed but unsuitable notification", (event) => {
    const { body, header } = notification(event);
    expect(() => inspectWaffoTestPayment(body, header, key, offer, "ORD_Example")).toThrow();
  });
});
