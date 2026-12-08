import { spawn, spawnSync } from "node:child_process";
import { copyFile, link, mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";

const port = 8796;
const fps = 24;
const baseUrl = `http://127.0.0.1:${port}`;
const outDir = resolve("apps/web/public/video");
const chromeExecutable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const tempDir = await mkdtemp(join(tmpdir(), "festival-guide-video-"));
const rawDir = join(tempDir, "raw");
const framesDir = join(tempDir, "frames");
await mkdir(rawDir, { recursive: true });
await mkdir(framesDir, { recursive: true });
await mkdir(outDir, { recursive: true });

function runTool(cmd, args, label) {
  const result = spawnSync(cmd, args, { stdio: "inherit" });
  if (result.status !== 0) throw new Error(`${label} failed with exit code ${result.status}`);
}

async function waitForServer(url, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still starting.
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("Local demo server did not become ready in time.");
}

function formatVttTime(seconds) {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const millis = Math.round((clamped - Math.floor(clamped)) * 1000);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
}

async function showBadge(page, step, text) {
  await page.evaluate(({ stepLabel, captionText }) => {
    let banner = document.getElementById("demo-guide-banner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "demo-guide-banner";
      Object.assign(banner.style, {
        position: "fixed",
        left: "50%",
        top: "14px",
        transform: "translateX(-50%)",
        zIndex: "999999",
        display: "flex",
        alignItems: "center",
        gap: "10px",
        padding: "9px 18px",
        borderRadius: "999px",
        background: "rgba(10, 16, 36, 0.94)",
        border: "1px solid rgba(239, 201, 133, 0.82)",
        boxShadow: "0 12px 30px rgba(0, 0, 0, 0.56)",
        color: "#f9f1e1",
        fontFamily: 'system-ui, -apple-system, "Avenir Next", sans-serif',
        fontSize: "15px",
        fontWeight: "600",
        letterSpacing: "0.01em",
        whiteSpace: "nowrap",
        pointerEvents: "none",
      });
      document.body.append(banner);
    }
    banner.replaceChildren();
    if (stepLabel) {
      const pill = document.createElement("span");
      pill.textContent = stepLabel;
      Object.assign(pill.style, {
        background: "#efc985",
        color: "#14101f",
        borderRadius: "999px",
        padding: "3px 10px",
        fontSize: "12px",
        fontWeight: "800",
        letterSpacing: "0.08em",
        textTransform: "uppercase",
      });
      banner.append(pill);
    }
    const label = document.createElement("span");
    label.textContent = captionText;
    banner.append(label);
  }, { stepLabel: step, captionText: text });
}

const server = spawn(process.execPath, ["tests/helpers/start-web.mjs", String(port)], {
  stdio: ["ignore", "inherit", "inherit"],
  env: {
    ...process.env,
    HTTP_PROXY: "",
    HTTPS_PROXY: "",
    ALL_PROXY: "",
    http_proxy: "",
    https_proxy: "",
    all_proxy: "",
    NO_PROXY: "127.0.0.1,localhost",
  },
});

const cues = [];
let recordStart = 0;
function markCue(caption) {
  const now = (Date.now() - recordStart) / 1000;
  if (cues.length > 0) cues.at(-1).end = now;
  cues.push({ start: now, end: now + 3, text: caption });
}

try {
  await waitForServer(baseUrl);
  const browser = await chromium.launch({ executablePath: chromeExecutable, headless: true });
  const rawFrames = [];
  let totalDuration = 0;
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const publicDomain = "https://festivalwithfriends.com";
    let recordedSlug = "";

    // Rewrite display URLs at the network layer so 127.0.0.1 never appears in any frame, input, or SVG poster.
    await page.route("**/create*", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const response = await route.fetch();
      let body = await response.text();
      const slugMatch = body.match(/\/c\/([a-zA-Z0-9_-]{22})/);
      if (slugMatch) recordedSlug = slugMatch[1];
      body = body
        .replace(new RegExp(`${baseUrl.replaceAll(".", "\\.")}/recover[^"\\s<\\\\]*`, "g"), `${publicDomain}/recover#token=••••••••••••`)
        .replaceAll(`${baseUrl}/c/`, `${publicDomain}/c/`);
      await route.fulfill({ response, body });
    });
    await page.route("**/api/v1/calendars/*/poster", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      if (typeof json?.data?.url === "string") {
        json.data.url = json.data.url.replace(baseUrl, publicDomain);
      }
      await route.fulfill({ response, json });
    });
    await page.route("**/manage/*", async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const response = await route.fetch();
      const contentType = response.headers()["content-type"] ?? "";
      if (!contentType.includes("text/html")) return route.fulfill({ response });
      const html = (await response.text()).replaceAll(`${baseUrl}/c/`, `${publicDomain}/c/`);
      await route.fulfill({ response, body: html });
    });

    // Load homepage cleanly first and capture poster image
    await page.goto(baseUrl, { waitUntil: "load" });
    await page.waitForTimeout(300);
    await page.screenshot({
      path: join(outDir, "how-it-works-poster.jpg"),
      type: "jpeg",
      quality: 86,
    });

    // Start lossless PNG screencast via Chrome DevTools Protocol
    const cdp = await context.newCDPSession(page);
    let writeChain = Promise.resolve();
    let frameIndex = 0;
    recordStart = Date.now();

    const saveFrame = (buffer, elapsedMs) => {
      const idx = ++frameIndex;
      const file = join(rawDir, `raw-${String(idx).padStart(5, "0")}.png`);
      rawFrames.push({ timeMs: Math.max(0, elapsedMs), file });
      writeChain = writeChain.then(() => writeFile(file, buffer));
    };

    // Capture frame 0 immediately
    saveFrame(await page.screenshot({ type: "png" }), 0);

    cdp.on("Page.screencastFrame", async ({ data, sessionId }) => {
      const elapsed = Date.now() - recordStart;
      saveFrame(Buffer.from(data, "base64"), elapsed);
      try {
        await cdp.send("Page.screencastFrameAck", { sessionId });
      } catch {
        // Ignore ack errors during teardown.
      }
    });
    await cdp.send("Page.startScreencast", {
      format: "png",
      maxWidth: 1280,
      maxHeight: 720,
      everyNthFrame: 1,
    });

    // Intro: Homepage hero
    markCue("Create a free countdown calendar and collect private wishes from friends.");
    await showBadge(page, "Overview", "Count down to 2027 with wishes from friends — free, no account needed");
    await page.waitForTimeout(2500);

    // Step 1: Create calendar & preview themes
    await page.getByRole("link", { name: /Create my calendar/i }).click();
    await page.waitForURL("**/create**");
    await page.waitForLoadState("networkidle");
    markCue("Step 1: Enter your name, pick a theme, and confirm your time zone.");
    await showBadge(page, "Step 1", "Name your calendar, pick a theme, and confirm your time zone");
    const form = page.getByRole("form", { name: "Calendar setup" });
    await page.waitForTimeout(600);
    await form.getByRole("textbox", { name: "Your name" }).click();
    await form.getByRole("textbox", { name: "Your name" }).pressSequentially("Alex", { delay: 75 });
    await form.getByRole("textbox", { name: "Calendar title" }).click();
    await form.getByRole("textbox", { name: "Calendar title" }).pressSequentially("Alex’s 2027 Countdown", { delay: 42 });
    await page.waitForTimeout(450);

    // Preview themes live (including Aurora Frost)
    await page.getByRole("radio", { name: "Aurora Frost" }).click();
    await page.waitForTimeout(800);
    await page.getByRole("radio", { name: "Winter Silver" }).click();
    await page.waitForTimeout(750);
    await page.getByRole("radio", { name: "Midnight Gold" }).click();
    await page.waitForTimeout(550);

    await form.getByRole("combobox", { name: /^Time zone/ }).fill("America/New_York");
    await form.getByRole("checkbox", { name: "I confirm this time zone" }).check();
    await page.waitForTimeout(450);
    await form.getByRole("button", { name: "Create my calendar" }).click();
    await page.getByRole("heading", { level: 1, name: "Your calendar is ready" }).waitFor();

    // Verify no 127.0.0.1 appears in any visible input or text
    const leakedLocalUrl = await page.evaluate(() => {
      const inputs = [...document.querySelectorAll("input")].map((el) => el.value).join("\n");
      return inputs.includes("127.0.0.1") || document.body.innerText.includes("127.0.0.1");
    });
    if (leakedLocalUrl) throw new Error("Local 127.0.0.1 URL leaked into walkthrough frame.");
    if (process.env.GUIDE_VIDEO_CHECK_DIR) {
      await page.screenshot({ path: join(process.env.GUIDE_VIDEO_CHECK_DIR, "ready-check.png") });
    }

    const publicUrl = `${baseUrl}/c/${recordedSlug}`;
    const manageUrl = `${baseUrl}/manage/${recordedSlug}`;
    markCue("Step 2: Save your private recovery link, then share the public link or poster.");
    await showBadge(page, "Step 2", "Save your private recovery link & share your public calendar");
    await page.waitForTimeout(2100);

    // Step 2: Preview SVG invitation poster
    const moreShare = page.getByText("More ways to share");
    await moreShare.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await moreShare.click();
    await page.waitForTimeout(350);
    const posterBtn = page.getByRole("button", { name: "Preview invitation poster" });
    await posterBtn.scrollIntoViewIfNeeded();
    await posterBtn.click();
    await page.getByRole("img", { name: /Invitation poster/i }).waitFor();
    await page.getByRole("img", { name: /Invitation poster/i }).scrollIntoViewIfNeeded();
    if (process.env.GUIDE_VIDEO_CHECK_DIR) {
      await page.screenshot({ path: join(process.env.GUIDE_VIDEO_CHECK_DIR, "poster-check.png") });
    }
    await showBadge(page, "Step 2", "Download a local invitation poster for group chats & stories");
    await page.waitForTimeout(2400);

    // Step 3: Public calendar -> pick an open day -> send a wish with Fireworks box
    await page.goto(publicUrl, { waitUntil: "load" });
    markCue("Step 3: Friends open your public link, pick an available day, and leave a wish.");
    await showBadge(page, "Step 3", "Friends pick an open day — wishes stay private until unlock");
    await page.waitForTimeout(2100);

    await page.getByRole("link", { name: /Send a wish for/i }).first().click();
    await page.getByRole("heading", { level: 1, name: "Send a wish" }).waitFor();
    await showBadge(page, "Step 3", "Choose a gift wrap and write a signed or anonymous wish");
    await page.waitForTimeout(550);
    await page.getByRole("radio", { name: /Fireworks box/i }).click();
    await page.waitForTimeout(450);
    const wishBox = page.getByRole("textbox", { name: "Your wish" });
    await wishBox.scrollIntoViewIfNeeded();
    await wishBox.click();
    await wishBox.pressSequentially("Wishing you a bright 2027 full of joy and adventures!", { delay: 30 });
    await page.getByRole("textbox", { name: "Your name" }).pressSequentially("Maya", { delay: 70 });
    await page.waitForTimeout(450);
    await page.getByRole("button", { name: "Send wish", exact: true }).click();
    await page.getByRole("heading", { name: "Your wish was delivered" }).waitFor();
    markCue("After delivering a wish, friends can create their own free calendar too.");
    await showBadge(page, "Step 3", "Wish delivered! Friends can create their own calendar next");
    await page.waitForTimeout(2100);

    // Step 4: Owner management page -> open unlocked wish -> fireworks reveal animation
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(manageUrl, { waitUntil: "load" });
    markCue("Step 4: Return to your management page on each unlock date to open wishes.");
    await showBadge(page, "Step 4", "Open unlocked wishes from your private management page");
    const openBtn = page.getByRole("button", { name: /Open wish for/i }).first();
    await openBtn.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await openBtn.click();
    await page.getByRole("dialog").waitFor();
    await showBadge(page, "Step 4", "Enjoy the reveal animation and read your friend’s note");
    await page.waitForTimeout(3800);

    totalDuration = (Date.now() - recordStart) / 1000;
    if (cues.length > 0) cues.at(-1).end = totalDuration;

    await cdp.send("Page.stopScreencast");
    await writeChain;
    await context.close();
  } finally {
    await browser.close();
  }

  // Resample captured frames to constant 24 fps timeline via hard links
  rawFrames.sort((a, b) => a.timeMs - b.timeMs);
  const totalFrames = Math.max(1, Math.ceil(totalDuration * fps));
  let cursor = 0;
  for (let i = 0; i < totalFrames; i++) {
    const targetMs = (i / fps) * 1000;
    while (cursor + 1 < rawFrames.length && rawFrames[cursor + 1].timeMs <= targetMs) {
      cursor++;
    }
    const targetPath = join(framesDir, `frame-${String(i + 1).padStart(5, "0")}.png`);
    await link(rawFrames[cursor].file, targetPath);
  }

  // Encode universal H.264 MP4 (faststart) inside tempDir so AVAssetWriter scratch files never touch public/
  const mp4Tmp = join(tempDir, "how-it-works.mp4");
  const mp4Out = join(outDir, "how-it-works.mp4");
  runTool("/usr/bin/swift", [
    resolve("scripts/encode-mp4.swift"), framesDir, mp4Tmp, String(fps),
  ], "H.264 MP4 encoding");
  await copyFile(mp4Tmp, mp4Out);

  // Write English WebVTT captions aligned to recorded steps
  const vttLines = ["WEBVTT", ""];
  for (const cue of cues) {
    vttLines.push(`${formatVttTime(cue.start)} --> ${formatVttTime(cue.end)}`);
    vttLines.push(cue.text);
    vttLines.push("");
  }
  await writeFile(join(outDir, "how-it-works.en.vtt"), vttLines.join("\n"));

  const [mp4Stat, posterStat] = await Promise.all([
    stat(mp4Out), stat(join(outDir, "how-it-works-poster.jpg")),
  ]);
  console.log(JSON.stringify({
    durationSeconds: Number(totalDuration.toFixed(1)),
    rawCapturedFrames: rawFrames.length,
    outputFrames: totalFrames,
    mp4KiB: Math.round(mp4Stat.size / 1024),
    posterKiB: Math.round(posterStat.size / 1024),
    cues: cues.length,
  }, null, 2));
} finally {
  server.kill("SIGTERM");
  await rm(tempDir, { recursive: true, force: true });
}
