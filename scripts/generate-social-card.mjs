import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const publicDir = resolve("apps/web/public");
const art = async (file) => `data:image/webp;base64,${(await readFile(resolve(publicDir, file))).toString("base64")}`;
const [sky, parcel, letter, star] = await Promise.all([
  art("art/midnight-sky.webp"), art("gifts/gift-box.webp"), art("gifts/letter.webp"), art("gifts/star.webp"),
]);

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Festival With Friends</title>
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; padding: 40px; color: #f9f1e1; background: #101831; font-family: Georgia, serif; }
      main { height: 550px; border: 2px solid #b49968; border-radius: 26px; padding: 75px 58px;
        display: grid; grid-template-columns: 1.15fr .85fr; gap: 32px; align-items: center;
        background: linear-gradient(90deg,#101831 8%,#101831a8 60%,#10183154), url("${sky}") center/cover; }
      p { margin: 0; color: #efc985; font: 600 18px system-ui,sans-serif; letter-spacing: .14em; text-transform: uppercase; }
      h1 { margin: 20px 0 24px; font-size: 78px; line-height: .96; font-weight: 400; letter-spacing: -.055em; }
      span { color: #e1cbaa; font: 24px system-ui,sans-serif; }
      .calendar { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; transform: rotate(-6deg); }
      .calendar div { display: grid; place-items: center; height: 126px; background: #162241cc; border: 1px solid #8a7258;
        border-radius: 12px; color: #efc985; font-size: 45px; }
      img { width: 108px; height: 108px; }
    </style>
    <main>
      <div><p>Festival With Friends</p><h1>Count down<br><em>with friends.</em></h1><span>A day, a wish, a little surprise.</span></div>
      <div class="calendar" aria-hidden="true"><div><img src="${parcel}" alt=""></div><div>✦</div>
        <div><img src="${letter}" alt=""></div><div><img src="${star}" alt=""></div></div>
    </main></html>`);
  await page.screenshot({ path: resolve(publicDir, "art/social-card.jpg"), type: "jpeg", quality: 86 });
} finally {
  await browser.close();
}
