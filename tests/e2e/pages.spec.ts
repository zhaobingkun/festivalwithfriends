import { expect, test, type Page } from "@playwright/test";

async function noHorizontalScroll(page: Page) {
  await expect.poll(() => page.evaluate<boolean>("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
}

test("fits 320px and 390px, shows every theme and wrapping, and has visible keyboard focus", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 860 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Count down with friends.");
    await expect(page.getByRole("region", { name: /Countdown to/ }).getByRole("listitem")).toHaveCount(8);
    await noHorizontalScroll(page);
    await page.goto("/themes");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Calendar themes");
    await expect(page.getByRole("link", { name: /Use this theme/ })).toHaveCount(3);
    await expect(page.locator(".gift-gallery li")).toHaveCount(10);
    await noHorizontalScroll(page);
  }

  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toHaveCSS("outline-style", "solid");
});

test("creates a calendar, previews theme and date, and keeps the owner note private", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 860 });
  await page.goto("/themes");
  await page.getByRole("link", { name: /Fireworks Night/ }).click();
  await expect(page.getByRole("radio", { name: "Fireworks Night" })).toBeChecked();
  const form = page.getByRole("form", { name: "Calendar setup" });
  await form.getByRole("textbox", { name: "Your name" }).fill("Alex");
  await form.getByRole("textbox", { name: "Calendar title" }).fill("The midnight club");
  await form.getByRole("textbox", { name: "Private note" }).fill("Only the owner should see this text");
  await form.getByRole("combobox", { name: /^Time zone/ }).fill("Asia/Tokyo");
  await form.getByRole("checkbox", { name: "I confirm this time zone" }).check();
  await expect(page.getByRole("complementary", { name: "Calendar preview" })).toContainText("The midnight club");
  await noHorizontalScroll(page);
  await form.getByRole("button", { name: "Create my calendar" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your calendar is ready");
  const recovery = await page.getByRole("textbox", { name: "Private recovery link" }).inputValue();
  expect(recovery).toContain("/recover#");
  await page.getByRole("link", { name: "Manage calendar" }).click();
  await expect(page.getByText("Only the owner should see this text")).toBeVisible();
  await page.getByRole("link", { name: "Open public calendar" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The midnight club");
  await expect(page.getByText("Only the owner should see this text")).toHaveCount(0);
  expect((await page.request.get(page.url())).headers()["x-robots-tag"]).toBe("noindex");
  await expect(page.getByRole("link", { name: /Preview gift for/ })).toHaveCount(8);
  await noHorizontalScroll(page);
  await page.getByRole("link", { name: /Preview gift for/ }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Gift preview");
  await expect(page.locator(".gift-gallery li")).toHaveCount(10);

  await page.context().clearCookies();
  const recoveryPage = await page.goto(recovery);
  expect(recoveryPage?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(page).toHaveURL(/\/recover$/);
  await page.getByRole("button", { name: "Recover calendar" }).click();
  await expect(page.getByText("Only the owner should see this text")).toBeVisible();

  await page.getByText("Replace your recovery link", { exact: true }).click();
  await page.getByRole("button", { name: "Replace recovery link" }).click();
  const replacement = await page.getByRole("textbox", { name: "New private recovery link" }).inputValue();
  expect(replacement).not.toEqual(recovery);
  const previous = new URL(recovery);
  const token = new URLSearchParams(previous.hash.slice(1));
  const denied = await page.request.post("/api/v1/auth/recover", {
    headers: { origin: previous.origin },
    data: { token: token.get("token"), slug: token.get("slug") },
  });
  expect(denied.status()).toBe(401);
});

test("can submit the creation form without browser JavaScript", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const page = await context.newPage();
    await page.goto("/create");
    const form = page.getByRole("form", { name: "Calendar setup" });
    await form.getByRole("textbox", { name: "Your name" }).fill("No scripts");
    await form.getByRole("combobox", { name: /^Time zone/ }).fill("UTC");
    await form.getByRole("checkbox", { name: "I confirm this time zone" }).check();
    await form.getByRole("button", { name: "Create my calendar" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your calendar is ready");
    await page.getByRole("link", { name: "Open calendar" }).click();
    await expect(page.getByText("No scripts's countdown")).toBeVisible();
  } finally {
    await context.close();
  }
});
