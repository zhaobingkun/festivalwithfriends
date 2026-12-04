import { expect, test, type Page } from "@playwright/test";

const origin = "http://127.0.0.1:8790";
const publisherScript = "/pagead/js/adsbygoogle.js";
const fakeCmp = `
  window.fakeAdRequests = 0;
  window.fakeRevocations = 0;
  window.adsbygoogle.push = () => {
    if (window.adsbygoogle.pauseAdRequests === 0 && document.querySelector("ins.adsbygoogle")) {
      window.fakeAdRequests++;
    }
  };
  const cmp = window.googlefc;
  let choice = 0;
  cmp.getGoogleConsentModeValues = () => ({
    adStoragePurposeConsentStatus: choice,
    adUserDataPurposeConsentStatus: choice,
    adPersonalizationPurposeConsentStatus: choice,
  });
  cmp.showRevocationMessage = () => { window.fakeRevocations++; };
  window.fakeConsent = (value) => {
    choice = value;
    for (const entry of cmp.callbackQueue) entry.CONSENT_MODE_DATA_READY?.();
  };
  for (const entry of cmp.callbackQueue) entry.CONSENT_API_READY?.();
  window.fakeConsent(0);
`;

async function installVendorMocks(page: Page, blockAds = false) {
  const requests: string[] = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    requests.push(url.hostname + url.pathname);
    if (url.hostname === "pagead2.googlesyndication.com" && url.pathname === publisherScript && !blockAds) {
      return route.fulfill({ contentType: "text/javascript", body: fakeCmp });
    }
    if (url.hostname === "www.googletagmanager.com" && url.pathname === "/gtag/js") {
      return route.fulfill({ contentType: "text/javascript", body: "window.fakeAnalyticsLoaded = true;" });
    }
    return route.abort("blockedbyclient");
  });
  return requests;
}

test("pauses AdSense until the Google CMP grants consent and stops after revocation", async ({ page }) => {
  const requests = await installVendorMocks(page);
  await page.goto(origin);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Count down");
  const change = page.getByRole("button", { name: "Change advertising preferences" });
  await expect(change).toBeVisible();
  await expect(page.locator("ins.adsbygoogle")).toHaveCount(0);
  expect(await page.evaluate("window.adsbygoogle.pauseAdRequests")).toBe(1);
  expect(await page.evaluate("window.fakeAdRequests")).toBe(0);

  for (const value of [2, 3, 4]) {
    await page.evaluate(`window.fakeConsent(${value})`);
    await expect(page.locator("ins.adsbygoogle")).toHaveCount(0);
    expect(await page.evaluate("window.fakeAdRequests")).toBe(0);
  }
  await page.evaluate("window.fakeConsent(1)");
  await expect(page.locator("ins.adsbygoogle")).toHaveCount(1);
  await expect.poll(() => page.evaluate("window.fakeAdRequests")).toBe(1);
  await change.click();
  await expect(page.locator("ins.adsbygoogle")).toHaveCount(0);
  expect(await page.evaluate("window.adsbygoogle.pauseAdRequests")).toBe(1);
  expect(await page.evaluate("window.fakeRevocations")).toBe(1);
  await page.evaluate("window.fakeConsent(1)");
  await expect(page.locator("ins.adsbygoogle")).toHaveCount(0);
  expect(requests).toEqual([`pagead2.googlesyndication.com${publisherScript}`]);

  await page.addInitScript("Object.defineProperty(navigator, 'globalPrivacyControl', { value: true })");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Count down");
  await expect(change).toHaveCount(0);
  expect(requests).toEqual([`pagead2.googlesyndication.com${publisherScript}`]);
});

test("keeps optional analytics off until allowed, honors removal and isolates private documents", async ({ page }) => {
  const requests = await installVendorMocks(page);
  await page.goto(origin);
  const allow = page.getByRole("button", { name: "Allow analytics" });
  const deny = page.getByRole("button", { name: "Keep analytics off" });
  await deny.click();
  await expect(deny).toHaveAttribute("aria-pressed", "true");
  expect(requests).not.toContain("www.googletagmanager.com/gtag/js");
  await allow.click();
  await expect.poll(() => page.evaluate("window.fakeAnalyticsLoaded")).toBe(true);
  const commands = await page.evaluate<string>("JSON.stringify(window.dataLayer.map(command => Array.from(command)))");
  expect(commands).toContain('"page_location":"https://new-year.festival.test/"');
  expect(commands).toContain('"send_page_view":false');
  expect(commands).not.toMatch(/\/recover|\/manage/);
  await deny.click();
  expect(await page.evaluate("window['ga-disable-G-TEST1234']")).toBe(true);
  await page.reload();
  await expect(deny).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate("window.fakeAnalyticsLoaded")).toBeUndefined();

  await allow.click();
  await expect.poll(() => page.evaluate("window.fakeAnalyticsLoaded")).toBe(true);
  const previous = requests.length;
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Create a calendar" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Create your calendar");
  expect(await page.evaluate("window.fakeAnalyticsLoaded")).toBeUndefined();
  expect(requests).toHaveLength(previous);
  for (const url of ["/recover", "/privacy", "/unknown"]) {
    await page.goto(origin + url);
    expect(await page.evaluate("window.fakeAnalyticsLoaded")).toBeUndefined();
    expect(await page.evaluate("window.fakeAdRequests")).toBeUndefined();
  }
  expect(requests).toHaveLength(previous);
});

test("leaves the guide, creation and privacy settings usable when the ad provider fails", async ({ page }) => {
  const requests = await installVendorMocks(page, true);
  await page.setViewportSize({ width: 320, height: 850 });
  await page.goto(origin + "/new-year");
  await expect.poll(() => requests).toContain(`pagead2.googlesyndication.com${publisherScript}`);
  await expect(page.locator("ins.adsbygoogle")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Change advertising preferences" })).toHaveCount(0);
  expect(await page.evaluate<boolean>("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
  await page.getByRole("link", { name: "Make a New Year calendar" }).click();
  await expect(page.getByRole("form", { name: "Calendar setup" })).toBeVisible();
});
