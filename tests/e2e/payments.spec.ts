import { expect, test } from "@playwright/test";
import { demoPayment, signPaymentFixture } from "../helpers/payment-fixture";

const origin = "http://127.0.0.1:8792";
test.use({ javaScriptEnabled: false });

test("creates a local test order from the owner page and displays the signed payment outcome", async ({ page }) => {
  const response = await page.request.post(`${origin}/api/v1/calendars`, {
    headers: { Origin: origin }, data: {
      festivalId: "new-year-2027", themeId: "midnight-gold", timezone: "UTC",
      nickname: "Alex", title: "Local purchase rehearsal", allowAnonymous: true,
    },
  });
  expect(response.status()).toBe(201);
  const { data: { manageUrl, slug } } = await response.json();
  const document = await page.goto(manageUrl);
  expect(document?.headers()["referrer-policy"]).toBe("same-origin");
  await expect(page.locator("meta[name=referrer]")).toHaveAttribute("content", "same-origin");
  const panel = page.getByRole("region", { name: "Test theme purchases" });
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Create test order for Winter Silver ($2.99)" }).click();
  await expect(panel.getByText(/pending/)).toBeVisible();
  const id = await panel.locator("code").textContent();
  expect(id).toMatch(/^[a-f0-9-]{36}$/);
  const signed = signPaymentFixture(id!, "paid");
  const paid = await page.request.post(`${origin}/api/v1/payments/webhook`, { data: signed.body, headers: signed.headers });
  expect(paid.status()).toBe(200);
  await panel.getByRole("button", { name: "Refresh test orders" }).click();
  await expect(panel.getByText(/paid/)).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Theme" }).locator(`option[value="${demoPayment.themeId}"]`)).toBeAttached();

  const setTheme = await page.request.patch(`${origin}/api/v1/calendars/${slug}`, {
    headers: { Origin: origin }, data: { themeId: demoPayment.themeId },
  });
  expect(setTheme.status()).toBe(200);
  await page.getByRole("link", { name: "Open public calendar" }).click();
  await expect(page.getByRole("heading", { name: "Local purchase rehearsal" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Test theme purchases" })).toHaveCount(0);
});
