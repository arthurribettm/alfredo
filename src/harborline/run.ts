/** `npm run harborline -- [--env staging] [--module orders] [--screen order-list] [--concurrency 3]` */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium, type Browser } from "playwright";
import { Api, pool, serverErrors, SystemDown } from "./api.js";
import { CATALOG, type CatalogScreen } from "./catalog.js";
import { runCheck, type Outcome } from "./check.js";
import { ENVIRONMENTS, PASSWORD, userOf, type Env, type Profile } from "./config.js";
import { snapshot } from "./data.js";
import { buildFindings, type Finding } from "./findings.js";
import { screenOutcomes } from "./outcomes.js";
import { compare, count, decide } from "./report.js";
import { visitScreens, type Visit } from "./screens.js";
import { SUITES } from "./suites.js";

const RESULTS = "results/harborline";

/** The same rule is checked on several screens: each pair is one row of the report. */
const key = (check: { id: string; screen: string }) => `${check.id}@${check.screen}`;

async function runEnvironment(browser: Browser, env: Env, screens: CatalogScreen[], concurrency: number, runId: string) {
  const started = Date.now();
  const api = await Api.login(env, userOf("admin"));
  const version = (await api.get<{ version: string }>("/api/version")).version;
  const visits = await visitScreens({ browser, env, screens, concurrency, resultsDir: RESULTS, runId });
  const data = await snapshot(api, concurrency);
  const selected = new Set(screens.map((s) => s.id));
  const all = (await Promise.all(SUITES.map((suite) => suite(data)))).flat();
  // A misspelled screen id would otherwise drop the check without a word.
  const orphan = all.find((c) => !CATALOG.some((s) => s.id === c.screen));
  if (orphan) throw new Error(`check ${orphan.id} names a screen that is not in the catalog: ${orphan.screen}`);
  const checks = all.filter((c) => selected.has(c.screen));
  const rules = await pool(checks, concurrency, runCheck);
  console.log(`${env.name} ${version}: ${visits.length} screens, ${rules.length} rule checks in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  return { env, version, visits, outcomes: [...screenOutcomes(visits), ...rules], durationMs: Date.now() - started };
}

/** One picture per finding and environment, taken as the profile that saw it. */
async function photograph(browser: Browser, findings: Finding[], environments: Env[], runId: string): Promise<void> {
  const directory = path.join(RESULTS, "screenshots", runId);
  await mkdir(directory, { recursive: true });
  for (const env of environments) {
    const pages = new Map<string, Awaited<ReturnType<Browser["newPage"]>>>();
    for (const finding of findings) {
      const evidence = finding.evidence.find((e) => e.environment === env.name && e.path);
      if (!evidence) continue;
      const profile = evidence.profile as Profile;
      let page = pages.get(profile);
      if (!page) {
        page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
        await page.context().request.post(`${env.baseUrl}/api/login`, { data: { username: userOf(profile), password: PASSWORD } });
        pages.set(profile, page);
      }
      const file = path.join(directory, `${finding.id}__${env.name}.png`);
      try {
        await page.goto(env.baseUrl + evidence.path, { timeout: 15_000 });
        await page.screenshot({ path: file });
        evidence.screenshot = path.relative(RESULTS, file).replace(/\\/g, "/");
      } catch { /* the finding stands without a picture */ }
    }
    for (const page of pages.values()) await page.context().close();
  }
}

export async function main(argv: string[]): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: { env: { type: "string" }, module: { type: "string" }, screen: { type: "string" }, concurrency: { type: "string", default: "3" }, out: { type: "string" } },
  });
  const list = (value: string | undefined) => value?.split(",").map((v) => v.trim());
  const pick = <T>(all: T[], wanted: string[] | undefined, name: (item: T) => string, what: string): T[] => {
    if (!wanted) return all;
    const unknown = wanted.filter((w) => !all.some((item) => name(item) === w));
    if (unknown.length) throw new Error(`unknown ${what}: ${unknown.join(", ")}`);
    return all.filter((item) => wanted.includes(name(item)));
  };
  const environments = pick<Env>([...ENVIRONMENTS], list(values.env), (e) => e.name, "environment");
  const modules = list(values.module);
  const ids = list(values.screen);
  pick(CATALOG, modules && CATALOG.filter((s) => modules.includes(s.module)).length === 0 ? modules : undefined, (s) => s.module, "module");
  const screens = pick(CATALOG, ids, (s) => s.id, "screen").filter((s) => !modules || modules.includes(s.module));
  const concurrency = Number(values.concurrency);
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 10) throw new Error("--concurrency must be 1..10");

  const started = Date.now();
  const runId = new Date().toISOString().replace(/[:.]/g, "-");
  const browser = await chromium.launch();
  try {
    const runs: Awaited<ReturnType<typeof runEnvironment>>[] = [];
    for (const env of environments) runs.push(await runEnvironment(browser, env, screens, concurrency, runId));
    const findings = buildFindings(runs.map((r) => ({ environment: r.env.name, outcomes: r.outcomes })));
    await photograph(browser, findings, environments, runId);
    const ran = environments.map((e) => e.name);
    const comparison = compare(findings, ran);
    const decision = decide(findings, comparison, ran, screens.length !== CATALOG.length);
    const report = {
      formatVersion: 1,
      runId,
      generatedAt: new Date().toISOString(),
      durationMs: Date.now() - started,
      concurrency,
      filters: { environments: ran, modules: modules ?? null, screens: ids ?? null },
      environments: runs.map((r) => ({ name: r.env.name, baseUrl: r.env.baseUrl, version: r.version, durationMs: r.durationMs, checks: count(r.outcomes.map((o) => o.classification)), serverErrors: serverErrors.filter((e) => e.env === r.env.name).length })),
      screens: screens.map((s) => ({
        id: s.id, module: s.module, profile: s.profile,
        results: Object.fromEntries(runs.map((r) => { const v = r.visits.find((x: Visit) => x.screen.id === s.id)!; return [r.env.name, { path: v.path, status: v.result.status, durationMs: v.result.durationMs, attempts: v.result.attempts }]; })),
      })),
      checks: [...new Set(runs.flatMap((r) => r.outcomes.map((o) => key(o.check))))].map((name) => {
        const first = runs.flatMap((r) => r.outcomes).find((o) => key(o.check) === name)!.check;
        return {
          ...first,
          results: Object.fromEntries(runs.flatMap((r) => r.outcomes.filter((o) => key(o.check) === name).map((o) => [r.env.name, { classification: o.classification, observations: o.count, durationMs: o.durationMs }]))),
        };
      }),
      findings,
      comparison,
      decision,
    };
    await mkdir(RESULTS, { recursive: true });
    const out = values.out ?? path.join(RESULTS, "run.json");
    await writeFile(out, JSON.stringify(report, null, 1));
    for (const f of findings) console.log(`${f.id} ${f.classification.padEnd(12)} ${f.severity.padEnd(6)} [${f.environments.map((e) => e[0]).join("")}] ${f.check} :: ${f.evidence[0]!.observed.slice(0, 110)}`);
    console.log(`decision: ${decision.value} · ${findings.length} findings · ${((Date.now() - started) / 1000).toFixed(1)}s · ${out}`);
  } finally {
    await browser.close();
  }
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error instanceof SystemDown ? `STOPPED, Harborline is down: ${error.message}` : error);
  process.exitCode = 2;
});
