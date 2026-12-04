import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "@playwright/test";
import { startLocalWorker } from "../tests/helpers/local-worker.mjs";

const worker = await startLocalWorker();
let browser;
try {
  const created = await fetch(worker.origin + "/api/v1/calendars", {
    method: "POST",
    headers: { origin: worker.origin, "content-type": "application/json" },
    body: JSON.stringify({
      festivalId: "new-year-2027", themeId: "midnight-gold", timezone: "UTC",
      nickname: "Local mobile fixture", allowAnonymous: true,
    }),
  });
  assert.equal(created.status, 201);
  const { data: { slug } } = await created.json();
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  const device = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
  const network = { urlPattern: "", latency: 150, downloadThroughput: 200_000, uploadThroughput: 93_750 };
  const cases = [
    ["home", "/", (page) => page.getByText("Do my friends need an account?", { exact: true }).tap()],
    ["create", "/create", (page) => page.getByRole("checkbox", { name: "I confirm this time zone" }).tap()],
    ["shared", `/c/${slug}`, (page) => page.getByText("More ways to share", { exact: true }).tap()],
  ];
  const results = [];
  const external = new Set();

  for (const [name, path, act] of cases) {
    for (let sample = 1; sample <= 3; sample++) {
      const context = await browser.newContext(device);
      try {
        const page = await context.newPage();
        await page.route("**/*", (route) => {
          const url = new URL(route.request().url());
          if (url.origin === worker.origin) return route.continue();
          external.add(url.hostname);
          return route.abort("blockedbyclient");
        });
        const cdp = await context.newCDPSession(page);
        await cdp.send("Network.enable");
        await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
        await cdp.send("Network.emulateNetworkConditionsByRule", { offline: false, matchedNetworkConditions: [network] });
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        await page.addInitScript(() => {
          const metrics = { lcpMs: null, cls: 0, interactionMs: null };
          window.rehearsalMetrics = metrics;
          let sessionStart = -Infinity;
          let lastShift = -Infinity;
          let sessionScore = 0;
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) metrics.lcpMs = entry.startTime;
          }).observe({ type: "largest-contentful-paint", buffered: true });
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (entry.hadRecentInput) continue;
              if (entry.startTime - lastShift > 1000 || entry.startTime - sessionStart > 5000) {
                sessionStart = entry.startTime;
                sessionScore = 0;
              }
              sessionScore += entry.value;
              lastShift = entry.startTime;
              metrics.cls = Math.max(metrics.cls, sessionScore);
            }
          }).observe({ type: "layout-shift", buffered: true });
          const interactions = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (entry.interactionId || entry.entryType === "first-input") {
                metrics.interactionMs = Math.max(metrics.interactionMs ?? 0, entry.duration);
              }
            }
          });
          interactions.observe({ type: "event", buffered: true, durationThreshold: 16 });
          interactions.observe({ type: "first-input", buffered: true });
        });
        const response = await page.goto(worker.origin + path, { waitUntil: "load" });
        assert.equal(response?.status(), 200);
        await page.waitForFunction(() => window.rehearsalMetrics.lcpMs !== null);
        // Include late paints and layout shifts before the first scripted input.
        await wait(1000);
        await act(page);
        await page.waitForFunction(() => window.rehearsalMetrics.interactionMs !== null);
        await wait(1000);
        const metrics = await page.evaluate(() => window.rehearsalMetrics);
        results.push({ page: name, sample, lcpMs: Math.round(metrics.lcpMs), cls: Number(metrics.cls.toFixed(4)),
          interactionMs: metrics.interactionMs });
      } finally {
        await context.close();
      }
    }
  }
  assert.equal(external.size, 0, "No external requests are expected in this local rehearsal.");
  console.log(JSON.stringify({ browser: browser.version(), device: device.viewport, cpuSlowdown: 4, network, results }, null, 2));
  if (results.some((entry) => entry.lcpMs > 2500 || entry.cls > 0.1 || entry.interactionMs > 200)) process.exitCode = 1;
} finally {
  try {
    await browser?.close();
  } finally {
    await worker.close();
  }
}
