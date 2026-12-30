import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { buildDashboard } from "../src/dashboard/build.js";
import { loadCatalog } from "../starter/src/config.js";

const catalog = await loadCatalog();
await buildDashboard(path.resolve("results"), path.resolve("site"), catalog.settings.historyLimit);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(new URL("../site/index.html", import.meta.url).href, { waitUntil: "networkidle" });
  await mkdir("reports", { recursive: true });
  const file = path.resolve("reports/dashboard.pdf");
  await page.pdf({ path: file, format: "A4", printBackground: true, preferCSSPageSize: true });
  console.log(`PDF written to ${file}`);
} finally { await browser.close(); }
