import { signPaymentFixture } from "../tests/helpers/payment-fixture.ts";

const [orderId, status, rawPort = "8789"] = process.argv.slice(2);
const port = Number(rawPort);
if (!/^[a-f0-9-]{36}$/.test(orderId ?? "") || !["paid", "cancelled", "refunded", "disputed"].includes(status) ||
    !Number.isSafeInteger(port) || port < 1024 || port > 65_535) {
  throw new Error("Usage: pnpm payment:event:local <order-id> <paid|cancelled|refunded|disputed> [port]");
}
const response = await fetch(`http://127.0.0.1:${port}/api/v1/payments/webhook`, {
  method: "POST", ...signPaymentFixture(orderId, status), redirect: "error", signal: AbortSignal.timeout(5000),
});
const data = await response.json().catch(() => undefined);
if (!response.ok || data?.data?.received !== true) throw new Error(`Local test notification failed (${response.status}).`);
console.log(`Local ${status} notification received.`);
