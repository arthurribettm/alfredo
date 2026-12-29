/** `npm run screenshots:panel` (after `npm run dashboard`): checks the panel in one browser and saves docs/assets/dashboard-v2/. */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const url = pathToFileURL(path.resolve("site/index.html")).href;
const out = "docs/assets/dashboard-v2";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors: string[] = [];

try {
  for (const [label, width, height] of [["desktop", 1366, 768], ["mobile", 390, 844]] as const) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    const shot = (name: string) => page.screenshot({ path: `${out}/${name}-${label}.png` });
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await overflow(), 0, `${label}: sideways scroll`);
    await shot("first-fold");
    await page.screenshot({ path: `results/panel-${label}.png`, fullPage: true });

    const rows = page.locator(".rows li:visible");
    const total = await rows.count();
    await page.selectOption("[name=situation]", "new");
    const onlyNew = await rows.count();
    await page.selectOption("[name=env]", "production");
    assert.equal(await rows.count(), 0, "nothing new in 4.3 shows in production");
    assert.ok(await page.locator(".empty").isVisible());
    await page.getByRole("button", { name: "Clear" }).click();
    await page.waitForFunction((n) => document.querySelectorAll(".rows li:not([hidden])").length === n, total);
    await page.selectOption("[name=module]", "finance");
    console.log(`${label}: ${total} findings, ${onlyNew} new, ${await rows.count()} in finance`);
    await page.getByRole("button", { name: "Clear" }).click();

    await page.locator(".module summary").nth(2).click();
    await page.locator("#coverage").evaluate((el) => el.scrollIntoView());
    assert.equal(await overflow(), 0, `${label}: sideways scroll with a module open`);
    await shot("coverage");
    await page.locator("#robot").evaluate((el) => el.scrollIntoView());
    await shot("robot");
    await page.locator("#robot").screenshot({ path: `results/panel-robot-${label}.png` });

    // A direct link, from a fresh load.
    const first = await page.locator(".rows a").first().getAttribute("href");
    await page.goto("about:blank");
    await page.goto(url + first);
    assert.ok(await page.locator(first!).isVisible());
    assert.ok(!(await page.locator("#overview").isVisible()));
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await overflow(), 0, `${label}: sideways scroll on a finding`);
    await shot("finding");
    await page.screenshot({ path: `results/panel-finding-${label}.png`, fullPage: true });

    // Keyboard only: skip link, a row, Enter, and back.
    await page.goto("about:blank");
    await page.goto(url);
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement!.className), "skip");
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      if (await page.evaluate(() => !!document.activeElement!.closest(".rows"))) break;
    }
    await page.keyboard.press("Enter");
    assert.ok(await page.locator(".finding:target").isVisible(), "Enter opens the finding");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement!.textContent), "Back to all findings");
    await page.keyboard.press("Enter");
    assert.ok(await page.locator("#findings").isVisible(), "back returns to the list");
    await page.close();
  }
  assert.deepEqual(errors, []);
  console.log("panel: ok");
} finally {
  await browser.close();
}
