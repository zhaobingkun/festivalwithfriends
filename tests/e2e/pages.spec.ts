import { randomBytes } from "node:crypto";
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
    await expect(page.getByRole("link", { name: /Use this theme/ })).toHaveCount(6);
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
  const createUrl = await page.getByRole("link", { name: /Fireworks Night/ }).getAttribute("href");
  let resumeHydration!: () => void;
  const hydration = new Promise<void>((resolve) => { resumeHydration = resolve; });
  await page.route(/\/_next\/static\/chunks\/.*\.js$/, async (route) => {
    await hydration;
    await route.continue();
  });
  const form = page.getByRole("form", { name: "Calendar setup" });
  try {
    await page.goto(createUrl!, { waitUntil: "commit" });
    await expect(page.getByRole("radio", { name: "Fireworks Night" })).toBeChecked();
    await form.getByRole("textbox", { name: "Your name" }).fill("Alex");
    await form.getByRole("textbox", { name: "Calendar title" }).fill("The midnight club");
    await form.getByRole("textbox", { name: "Private note" }).fill("Only the owner should see this text");
    await form.getByRole("combobox", { name: /^Time zone/ }).fill("Asia/Tokyo");
    await form.getByRole("checkbox", { name: "I confirm this time zone" }).check();
  } finally {
    resumeHydration();
  }
  await expect(page.getByRole("complementary", { name: "Calendar preview" })).toContainText("The midnight club");
  await noHorizontalScroll(page);
  await form.getByRole("button", { name: "Create my calendar" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your calendar is ready");
  const recovery = await page.getByRole("textbox", { name: "Private recovery link" }).inputValue();
  expect(recovery).toContain("/recover#");
  await page.getByRole("link", { name: "Manage calendar" }).click();
  await expect(page.getByRole("textbox", { name: "Private description" })).toHaveValue("Only the owner should see this text");
  await page.getByRole("link", { name: "Open public calendar" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The midnight club");
  await expect(page.getByText("Only the owner should see this text")).toHaveCount(0);
  expect((await page.request.get(page.url())).headers()["x-robots-tag"]).toBe("noindex");
  await expect(page.getByRole("link", { name: /Send a wish for/ })).toHaveCount(8);
  await noHorizontalScroll(page);
  await page.getByRole("link", { name: /Send a wish for/ }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Send a wish");
  await expect(page.locator(".gift-choice")).toHaveCount(10);

  await page.context().clearCookies();
  const recoveryPage = await page.goto(recovery);
  expect(recoveryPage?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(page).toHaveURL(/\/recover$/);
  await page.getByRole("button", { name: "Recover calendar" }).click();
  await expect(page.getByRole("textbox", { name: "Private description" })).toHaveValue("Only the owner should see this text");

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

test("can create a calendar and send a signed wish without browser JavaScript", async ({ browser, baseURL }) => {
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
    await page.getByRole("link", { name: /Send a wish for/ }).first().click();
    await page.getByRole("textbox", { name: "Your wish" }).fill("A wish submitted without scripts.");
    await page.getByRole("textbox", { name: "Your name" }).fill("No scripts");
    await page.getByRole("button", { name: "Send wish", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Your wish was delivered" })).toBeVisible();
  } finally {
    await context.close();
  }
});

test("sends private wishes, opens only unlocked days, and manages a calendar at 320px", async ({ page, browser, baseURL }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 860 });
  await page.goto("/create");
  const setup = page.getByRole("form", { name: "Calendar setup" });
  await setup.getByRole("textbox", { name: "Your name" }).fill("Test owner");
  await setup.getByRole("combobox", { name: /^Time zone/ }).fill("UTC");
  await setup.getByRole("checkbox", { name: "I confirm this time zone" }).check();
  await setup.getByRole("button", { name: "Create my calendar" }).click();
  await expect(page.getByRole("heading", { name: "Your calendar is ready" })).toBeVisible();
  const manageUrl = await page.getByRole("link", { name: "Manage calendar" }).getAttribute("href");
  const shareUrl = await page.getByRole("textbox", { name: "Public calendar link" }).inputValue();
  const wish = "Please keep this <b>wish</b> private. 🎁";
  const futureWish = "This future message must remain sealed.";
  const sender = await browser.newContext({ baseURL, viewport: { width: 320, height: 860 } });
  try {
    const guest = await sender.newPage();
    await guest.goto(shareUrl);
    const issued = (await sender.cookies()).find(({ name }) => name === "__Host-ff_visitor");
    expect(issued).toMatchObject({ secure: true, httpOnly: true, sameSite: "Lax", path: "/" });
    await guest.getByRole("link", { name: /Send a wish for/ }).first().click();
    expect((await sender.cookies()).find(({ name }) => name === "__Host-ff_visitor")?.value).toBe(issued?.value);
    await noHorizontalScroll(guest);
    await guest.getByText("Get a writing prompt").click();
    await guest.locator(".wish-prompts button").first().click();
    await expect(guest.getByRole("textbox", { name: "Your wish" })).not.toHaveValue("");
    await guest.getByRole("textbox", { name: "Your wish" }).fill(wish);
    await guest.getByRole("textbox", { name: "Your name" }).fill("A test friend");
    await guest.getByRole("button", { name: "Send wish", exact: true }).click();
    await expect(guest.getByRole("heading", { name: "Your wish was delivered" })).toBeVisible();
    await guest.getByRole("link", { name: "Back to calendar" }).click();
    await expect(guest.getByText("Wish received")).toHaveCount(1);
    await expect(guest.getByText(wish)).toHaveCount(0);
    await guest.getByRole("link", { name: /Send a wish for/ }).last().click();
    await guest.getByRole("textbox", { name: "Your wish" }).fill(futureWish);
    await guest.getByRole("checkbox", { name: "Send anonymously" }).check();
    await expect(guest.getByRole("textbox", { name: "Your name" })).toHaveCount(0);
    await guest.getByRole("button", { name: "Send wish", exact: true }).click();
    await expect(guest.getByRole("heading", { name: "Your wish was delivered" })).toBeVisible();
    await guest.getByRole("link", { name: "Back to calendar" }).click();
    await guest.getByText("Report this calendar", { exact: true }).click();
    await guest.getByRole("textbox", { name: "Reason for reporting" }).fill("A synthetic browser report");
    await guest.getByRole("button", { name: "Send report" }).click();
    await expect(guest.getByRole("status", { name: "" }).filter({ hasText: "Thanks. Your report was received." })).toBeVisible();
    await guest.goto(manageUrl!);
    await expect(guest.getByRole("heading", { level: 1, name: "Open your calendar" })).toBeVisible();
  } finally {
    await sender.close();
  }

  const privatePage = await page.goto(manageUrl!);
  expect(await privatePage?.text()).not.toContain(futureWish);
  expect(await privatePage?.text()).not.toContain(wish);
  await noHorizontalScroll(page);
  await expect(page.locator(".owner-slot").last()).toContainText("Locked");
  await expect(page.getByRole("button", { name: /Open wish for/ })).toHaveCount(1);
  await page.getByRole("button", { name: /Open wish for/ }).click();
  const opened = page.getByRole("dialog");
  await expect(opened.getByText(wish, { exact: true })).toBeVisible();
  await expect(opened.locator(".wish-body b")).toHaveCount(0);
  await expect(opened.getByText("From A test friend")).toBeVisible();
  await expect(opened.getByRole("button", { name: "Skip animation" })).toHaveCount(0);
  await opened.getByRole("button", { name: "Close wish" }).click();
  await expect(opened).not.toBeVisible();
  await expect(page.locator(".owner-slot").first()).toContainText("Opened");

  await page.getByRole("button", { name: "Pause wishes" }).click();
  await expect(page.getByText("Wishes paused.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Resume wishes" }).click();
  await expect(page.getByText("Wishes resumed.", { exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "Calendar title" }).fill("Edited live calendar");
  await page.getByRole("combobox", { name: "Theme", exact: true }).selectOption("fireworks-night");
  await page.getByRole("button", { name: "Save calendar settings" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Edited live calendar");
  const publicApi = new URL(shareUrl);
  publicApi.pathname = publicApi.pathname.replace("/c/", "/api/v1/calendars/");
  const edited = await page.request.get(publicApi.href);
  expect(await edited.json()).toMatchObject({ data: { theme: { id: "fireworks-night" } } });
  await expect(page.locator(".owner-slot").last()).toContainText("Locked");
  await page.getByRole("button", { name: "Delete wish", exact: true }).first().click();
  await expect(opened.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(opened).not.toBeVisible();
  await page.getByRole("button", { name: "Delete wish", exact: true }).first().click();
  await opened.getByRole("button", { name: "Delete wish", exact: true }).click();
  await expect(page.locator(".owner-slot").first()).toContainText("No wish yet");

  await page.getByRole("button", { name: "Delete calendar", exact: true }).click();
  await opened.getByRole("button", { name: "Delete calendar", exact: true }).click();
  await expect(page).toHaveURL(new URL("/", baseURL).href);
  expect((await page.request.get(shareUrl)).status()).toBe(404);
});

test("plays five configured reveal effects and allows a keyboard user to skip each one", async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const origin = new URL(baseURL!).origin;
  const created = await page.request.post("/api/v1/calendars", { headers: { origin }, data: {
    festivalId: "new-year-2027", nickname: "Effects test", themeId: "midnight-gold",
    timezone: "UTC", allowAnonymous: true,
  } });
  expect(created.status()).toBe(201);
  const { data: { slug, manageUrl } } = await created.json();
  const path = `/api/v1/calendars/${slug}`;
  const calendar = await page.request.get(path);
  const { data: { slots } } = await calendar.json();
  const effects = [
    ["firework", "fireworks"], ["confetti-box", "confetti"], ["star", "sparkles"], ["heart-box", "hearts"], ["snow-box", "snow"],
  ] as const;
  for (const [index, [giftType]] of effects.entries()) {
    const response = await page.request.post(`${path}/gifts`, {
      headers: { origin, cookie: `__Host-ff_visitor=${randomBytes(16).toString("base64url")}` },
      data: { slotId: slots[index].id, giftType, anonymous: true, message: `Synthetic wish ${index + 1}` },
    });
    expect(response.status()).toBe(201);
  }
  await page.goto(manageUrl);
  for (const [index, [, animation]] of effects.entries()) {
    const slot = page.locator(".owner-slot").nth(index);
    await slot.getByRole("button", { name: /Open wish for/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator(`.gift-effect--${animation}`)).toHaveCSS("animation-name", animation);
    const skip = dialog.getByRole("button", { name: "Skip animation" });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog.getByText(`Synthetic wish ${index + 1}`, { exact: true })).toBeVisible();
    await expect(dialog.getByText("From an anonymous friend")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(slot).toContainText("Opened");
  }
  await page.locator(".owner-slot").first().getByRole("button", { name: /Open wish for/ }).click();
  await expect(page.getByRole("dialog").getByText("Synthetic wish 1", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Skip animation" })).toHaveCount(0);
});
