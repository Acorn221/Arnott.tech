/**
 * Photographs the cube for the link preview, once with every sticker each color.
 * Needs the dev server. Afterwards, run pack.py on the same folder.
 *
 *   node scripts/link-preview/capture.mjs <folder>
 */
import { chromium } from "@playwright/test";

const COLORS = "ROWYGB";
const STICKER_COUNT = 54;
const folder = process.argv[2];

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-angle=vulkan", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({
  viewport: { width: 1200, height: 630 },
  deviceScaleFactor: 2,
  colorScheme: "light",
});
await page.goto("http://localhost:5173/?solved");
await page.waitForFunction(() => window.__cube__?.hasState);

await page.evaluate(() => {
  for (const element of document.querySelectorAll("header, main")) element.style.visibility = "hidden";
  document.querySelector("[data-cube-gap]")?.remove();
  document.body.insertAdjacentHTML(
    "afterbegin",
    `<div data-cube-gap style="position:fixed;pointer-events:none;width:730px;height:730px;left:480px;top:-50px"></div>
    <div style="position:fixed;z-index:50;left:72px;top:50%;transform:translateY(-50%);font-size:104px;line-height:1;font-weight:600;letter-spacing:-.035em;color:#111">
      <img src="/src/pages/Home/james.webp" style="width:132px;height:132px;border-radius:50%;display:block;margin-bottom:34px">
      James<br>Arnott
      <div style="font-size:34px;font-weight:400;letter-spacing:0;color:#6b6b6b;margin-top:26px">@ Bay Area Labs</div>
    </div>`,
  );
  window.dispatchEvent(new Event("resize"));
});
await page.waitForTimeout(5000);

// Just starting to come apart, and perfectly still, so only the colors differ
await page.evaluate(() => {
  const freeze = (object, values) => {
    for (const [key, value] of Object.entries(values)) {
      Object.defineProperty(object, key, { get: () => value, set() {} });
    }
  };
  freeze(window.__pose__, { progress: 0.25, looseness: 0.35, isLoose: true, time: 5 });
  freeze(window.__cube__, { isIdle: false, idleStrength: 0 });
  const [x, y] = [0.45 / 2, 0.62 / 2];
  window.__cube__.orientation.set(
    Math.sin(x) * Math.cos(y),
    Math.cos(x) * Math.sin(y),
    Math.sin(x) * Math.sin(y),
    Math.cos(x) * Math.cos(y),
  );
});

const capture = async (name, getColor) => {
  const state = Array.from({ length: STICKER_COUNT }, (_, i) => COLORS[getColor(i)]).join("");
  await page.evaluate((next) => {
    window.__cube__.state = next;
    window.__cube__.onChange();
  }, state);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${folder}/${name}.png` });
};

for (const [i, color] of [...COLORS].entries()) await capture(color, () => i);
// Each sticker has its own combination of these, which says where it is in the picture
await capture("digit-0", (i) => i % 6);
await capture("digit-1", (i) => Math.floor(i / 6) % 6);
await capture("digit-2", (i) => Math.floor(i / 36));
// To check the result against
await capture("check", (i) => (i * 7 + Math.floor(i / 5)) % 6);
await browser.close();
