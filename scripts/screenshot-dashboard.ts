import { mkdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

/**
 * Takes the README screenshots of the real dashboard (run `npm run demo` first).
 *   docs/assets/dashboard.png       the top of the dashboard
 *   docs/assets/dashboard-full.png  the whole page
 *   docs/assets/failure-detail.png  one expanded failure with its screenshot
 */
async function main(): Promise<void> {
  const site = path.resolve("site", "index.html");
  const out = path.resolve("docs", "assets");
  await mkdir(out, { recursive: true });

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    await page.goto(pathToFileURL(site).href);
    await page.waitForLoadState("load");

    await page.screenshot({ path: path.join(out, "dashboard.png"), clip: { x: 0, y: 0, width: 1280, height: 900 } });

    const first = page.locator("details.fail").first();
    if (await first.count()) {
      await first.evaluate((el) => ((el as HTMLDetailsElement).open = true));
      await page.waitForTimeout(500);
      await first.scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(out, "dashboard-full.png"), fullPage: true });
      await first.screenshot({ path: path.join(out, "failure-detail.png") });
    } else {
      await page.screenshot({ path: path.join(out, "dashboard-full.png"), fullPage: true });
    }
    console.log(`Screenshots written to ${path.relative(process.cwd(), out)}`);
  } finally {
    await browser.close();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
