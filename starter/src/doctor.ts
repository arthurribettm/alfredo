// Checks everything the robot needs and says what to fix. Usage: npm run doctor
import { existsSync } from "node:fs";
import { chromium, type Browser } from "playwright";
import { lintCatalog, loadCatalog, resolveSecret, resolveUrl } from "./config.js";
import { loginOnce } from "./runner.js";
import type { Catalog } from "./types.js";

let problems = 0;
const ok = (text: string) => console.log(`  ok    ${text}`);
const fix = (text: string) => { problems++; console.log(`  FIX   ${text}`); };

const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);
if (major > 20 || (major === 20 && minor >= 12)) ok(`Node.js ${process.versions.node}`);
else fix(`Node.js ${process.versions.node} is too old: install 20.12 or newer`);

let browser: Browser | undefined;
try {
  browser = await chromium.launch();
  ok("browser starts");
} catch {
  fix("the browser does not start: run `npx playwright install chromium`");
}

if (existsSync(".env")) process.loadEnvFile(".env");
let catalog: Catalog | undefined;
try {
  catalog = await loadCatalog();
  const weak = lintCatalog(catalog);
  for (const p of weak) fix(p);
  if (!weak.length) ok(`catalog: ${catalog.screens.length} screens, ${catalog.environments.length} environment(s)`);
} catch (err) {
  fix((err as Error).message);
}

for (const env of catalog?.environments ?? []) {
  const needed = Object.values(env.credentials ?? {}).filter((v) => v.startsWith("env:"));
  const missing = needed.filter((v) => { try { return !resolveSecret(v); } catch { return true; } }).map((v) => v.slice(4));
  if (missing.length) fix(`${env.name}: set ${missing.join(", ")} in .env${existsSync(".env") ? "" : " (copy .env.example to .env)"}`);

  const optional = env.onDemand ? " (only needed with --env)" : "";
  try {
    const response = await fetch(resolveUrl(env, catalog!.auth?.path ?? "/"), { signal: AbortSignal.timeout(10_000) });
    ok(`${env.name}: ${env.baseUrl} answers (HTTP ${response.status})`);
  } catch {
    if (env.onDemand) console.log(`  skip  ${env.name}: ${env.baseUrl} does not answer${optional}`);
    else fix(`${env.name}: ${env.baseUrl} does not answer. Is the system up, the address right, the VPN on?`);
    continue;
  }
  if (browser && catalog!.auth && !missing.length) {
    try {
      await loginOnce(browser, catalog!, env);
      ok(`${env.name}: login works`);
    } catch {
      fix(`${env.name}: login failed. Check the user and password in .env and the "auth" selectors in the catalog`);
    }
  }
}

await browser?.close();
console.log(problems ? `\n${problems} thing(s) to fix.` : "\nReady to run.");
process.exitCode = problems ? 1 : 0;
