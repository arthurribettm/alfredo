/** `npm run screenshots:panel` (after `npm run dashboard`): checks the panel in one browser and saves docs/assets/dashboard-v3/. */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Page } from "playwright";

const out = "docs/assets/dashboard-v3";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors: string[] = [];

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const scroll = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);

try {
  for (const lang of ["en", "pt"]) {
    const url = (file: string) => pathToFileURL(path.resolve("site", lang === "pt" ? "pt" : "", file)).href;
    for (const [device, width, height] of [["desktop", 1366, 768], ["mobile", 390, 844]] as const) {
      const page = await browser.newPage({ viewport: { width, height } });
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      const open = async (file: string) => {
        await page.goto(url(file));
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await overflow(page), 0, `${lang} ${device} ${file}: sideways scroll`);
      };
      const shot = (name: string) => page.screenshot({ path: `${out}/${name}-${lang}-${device}.png` });

      await open("index.html");
      if (device === "desktop") assert.equal(await scroll(page), 0, `${lang}: the entrance scrolls at 1366x768`);
      await shot("entry");
      await open("problems.html");
      const first = (await page.locator(".row").first().getAttribute("href"))!;
      if (device === "mobile") {
        await shot("list");
        await page.locator(".row").first().click();
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await overflow(page), 0, `${lang}: sideways scroll on a problem`);
        assert.ok(!(await page.locator(".list").isVisible()), "one step at a time");
        await shot("detail");
        await page.locator(".back a").click();
        assert.ok(await page.locator(".list").isVisible(), "back returns to the list");
      } else {
        await shot("problems");
        await open(first);
        assert.ok(await page.locator(".row[aria-current=page]").isVisible(), "a shared address selects its row");
      }

      await open("screens.html");
      if (device === "mobile") await shot("map");
      else await shot("screens");
      await page.locator("a.sq").nth(3).click();
      assert.equal(await page.locator(".panel:visible").count(), 1, "one summary at a time");

      for (const file of ["robot.html", "how.html", "known.html", "fixed.html"]) {
        await open(file);
        const name = file.replace(".html", "");
        if (device === "desktop" && (name === "robot" || name === "how")) await shot(name);
      }

      // Keyboard only: the skip link, then a row, then Enter.
      await open("problems.html");
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement!.className), "skip");
      for (let i = 0; i < 20; i++) {
        await page.keyboard.press("Tab");
        if (await page.evaluate(() => document.activeElement!.className === "row")) break;
      }
      await page.keyboard.press("Enter");
      await page.waitForURL(/problem-F-/);
      await page.close();
    }
  }
  assert.deepEqual(errors, []);
  console.log("panel: ok");
} finally {
  await browser.close();
}
