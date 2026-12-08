import { expect, test } from "@playwright/test";
import { demoPayment } from "../helpers/payment-fixture";

const origin = "http://127.0.0.1:8793";
test.use({ javaScriptEnabled: false });

test("completes hosted Waffo checkout from the owner page and unlocks the paid theme via signed webhook", async ({ page }) => {
  await page.goto(`${origin}/themes`);
  await expect(page.getByRole("heading", { name: "Premium edition themes" })).toBeVisible();
  await expect(page.getByText("$2.99")).toBeVisible();

  const response = await page.request.post(`${origin}/api/v1/calendars`, {
    headers: { Origin: origin },
    data: {
      festivalId: "new-year-2027",
      themeId: "midnight-gold",
      timezone: "UTC",
      nickname: "Alex",
      title: "Waffo checkout rehearsal",
      allowAnonymous: true,
    },
  });
  expect(response.status()).toBe(201);
  const { data: { manageUrl, slug } } = await response.json();

  const document = await page.goto(manageUrl);
  expect(document?.headers()["referrer-policy"]).toBe("same-origin");
  await expect(page.locator("meta[name=referrer]")).toHaveAttribute("content", "same-origin");

  const panel = page.getByRole("region", { name: "Premium themes" });
  await expect(panel).toBeVisible();
  await expect(panel.getByText(/Sandbox test checkout is active/)).toBeVisible();

  // Clicking unlock creates a signed Waffo checkout session and redirects to the hosted checkout page
  await panel.getByRole("button", { name: "Unlock Winter Silver ($2.99)" }).click();
  await expect(page.getByRole("heading", { name: "Waffo Test Checkout" })).toBeVisible();
  await expect(page.getByText("Amount: $2.99 USD")).toBeVisible();

  // Completing payment triggers a real RSA-SHA256 signed webhook and returns to the management page
  await page.getByRole("button", { name: "Complete test payment" }).click();
  await expect(page).toHaveURL(new RegExp(`^${origin}/manage/${slug}\\?checkout=success#payments$`));
  await expect(panel.getByText(/Payment confirmed/)).toBeVisible();
  await expect(panel.getByText(/Unlocked/)).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Theme" }).locator(`option[value="${demoPayment.themeId}"]`)).toBeAttached();

  const setTheme = await page.request.patch(`${origin}/api/v1/calendars/${slug}`, {
    headers: { Origin: origin },
    data: { themeId: demoPayment.themeId },
  });
  expect(setTheme.status()).toBe(200);
});
