/**
 * Capture full-page PNGs for env A vs env B at Mobile and iPad presets
 * (aligned with ui-compare-extension VIEWPORT_PRESETS; entire scrollable document).
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_ROOT = path.join(__dirname, "output", "wembley-arthur-house");

const URL_A =
  "https://greystar-velocity-dev.vercel.app/en/locations/united-kingdom/london/wembley-arthur-house";
const URL_B =
  "https://www.canvas-world.com/en/locations/united-kingdom/london/wembley-arthur-house";

/** @type {const} */
const VIEWPORTS = [
  {
    id: "mobile",
    label: "Mobile (390×844, 3×)",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  },
  {
    id: "tablet",
    label: "iPad (1024×1366, 2×)",
    viewport: { width: 1024, height: 1366 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
];

const NAV_TIMEOUT_MS = 90_000;
const SETTLE_MS = 3_000;
/** Full-page stitching can be slow on tall pages at 2×/3× DPR. */
const SCREENSHOT_TIMEOUT_MS = 180_000;

/**
 * @param {import('playwright').Page} page
 * @param {string} url
 */
async function gotoSettle(page, url) {
  await page.goto(url, {
    waitUntil: "domcontentloaded",
    timeout: NAV_TIMEOUT_MS,
  });
  await delay(SETTLE_MS);
}

/**
 * @param {import('playwright').Browser} browser
 * @param {typeof VIEWPORTS[number]} vp
 */
async function captureViewport(browser, vp) {
  const context = await browser.newContext({
    viewport: vp.viewport,
    deviceScaleFactor: vp.deviceScaleFactor,
    isMobile: vp.isMobile,
    hasTouch: vp.hasTouch,
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  });
  const page = await context.newPage();
  const dir = path.join(OUT_ROOT, vp.id);
  await mkdir(dir, { recursive: true });

  const meta = {
    viewport: vp.label,
    layout: vp.viewport,
    deviceScaleFactor: vp.deviceScaleFactor,
    fullPage: true,
    captures: /** @type {Array<{ env: string, url: string, file: string, ok: boolean, error?: string }>} */ ([]),
  };

  for (const { env, url } of [
    { env: "A", url: URL_A },
    { env: "B", url: URL_B },
  ]) {
    const file = path.join(dir, `${env}.png`);
    try {
      await gotoSettle(page, url);
      await page.screenshot({
        path: file,
        type: "png",
        fullPage: true,
        timeout: SCREENSHOT_TIMEOUT_MS,
      });
      meta.captures.push({ env, url, file, ok: true });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      meta.captures.push({ env, url, file, ok: false, error: msg });
    }
  }

  await writeFile(path.join(dir, "meta.json"), JSON.stringify(meta, null, 2), "utf8");
  await context.close();
  return meta;
}

async function main() {
  await mkdir(OUT_ROOT, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const summary = { generatedAt: new Date().toISOString(), results: [] };
  try {
    for (const vp of VIEWPORTS) {
      const meta = await captureViewport(browser, vp);
      summary.results.push(meta);
    }
  } finally {
    await browser.close();
  }
  await writeFile(path.join(OUT_ROOT, "summary.json"), JSON.stringify(summary, null, 2), "utf8");
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
