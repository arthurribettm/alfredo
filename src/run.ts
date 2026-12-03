import { appendFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { loadCatalog, screensFor } from "./config.js";
import { loginOnce, runScreen, type RunContext } from "./runner.js";
import { summarize } from "./summary.js";
import type { Environment, RunResult, Screen, ScreenResult } from "./types.js";

const HELP = `Alfredo robot

Usage: npm run robot -- [options]

  --config <file>     Catalog file (default: screens.config.json, or $ALFREDO_CONFIG)
  --env <names>       Comma-separated environments to run (default: all)
  --screen <names>    Comma-separated screens to run (default: all)
  --out <dir>         Results directory (default: results)
  --headed            Show the browser
  --exit-zero         Exit 0 even when screens fail (the demo target is broken on purpose)
  --help              Show this help

Exit codes: 0 = all passed (or --exit-zero), 1 = at least one screen failed, 2 = the robot itself could not run.`;

export function runId(date = new Date()): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "").replace("T", "-");
}

async function pool<T, R>(items: T[], size: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await worker(items[i]!);
      }
    }),
  );
  return out;
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      config: { type: "string" },
      env: { type: "string" },
      screen: { type: "string" },
      out: { type: "string", default: "results" },
      headed: { type: "boolean", default: false },
      "exit-zero": { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) {
    console.log(HELP);
    return 0;
  }

  const catalog = await loadCatalog(values.config);
  const wantedEnvs = values.env?.split(",").map((s) => s.trim());
  const wantedScreens = values.screen?.split(",").map((s) => s.trim());
  for (const n of wantedEnvs ?? []) {
    if (!catalog.environments.some((e) => e.name === n)) throw new Error(`Unknown environment "${n}"`);
  }
  for (const n of wantedScreens ?? []) {
    if (!catalog.screens.some((s) => s.name === n)) throw new Error(`Unknown screen "${n}"`);
  }

  const environments = catalog.environments.filter((e) => !wantedEnvs || wantedEnvs.includes(e.name));
  const tasks: { env: Environment; screen: Screen }[] = [];
  for (const env of environments) {
    for (const screen of screensFor(catalog, env)) {
      if (!wantedScreens || wantedScreens.includes(screen.name)) tasks.push({ env, screen });
    }
  }
  if (!tasks.length) throw new Error("Nothing to run: the filters matched no screen.");

  const resultsDir = path.resolve(values.out ?? "results");
  const id = runId();
  const startedAt = new Date();
  const concurrency = Number(process.env.ALFREDO_CONCURRENCY) || catalog.settings.concurrency;
  const headed = values.headed || process.env.ALFREDO_HEADED === "1";

  console.log(`Alfredo run ${id}: ${tasks.length} screen checks, ${environments.length} environment(s), concurrency ${concurrency}`);
  const browser = await chromium.launch({ headless: !headed });
  try {
    const ctx: RunContext = { browser, catalog, resultsDir, runId: id };

    // Log in once per environment that has at least one screen needing it.
    const states = new Map<string, Awaited<ReturnType<typeof loginOnce>>>();
    for (const env of environments) {
      if (tasks.some((t) => t.env === env && t.screen.login)) {
        states.set(env.name, await loginOnce(browser, catalog, env));
        console.log(`  logged in to ${env.name}`);
      }
    }

    const results: ScreenResult[] = await pool(tasks, concurrency, async ({ env, screen }) => {
      const r = await runScreen(ctx, env, screen, states.get(env.name));
      const mark = r.status === "pass" ? (r.flaky ? "PASS (flaky)" : "PASS") : "FAIL";
      console.log(`  ${mark.padEnd(12)} ${env.name} / ${screen.name} (${r.durationMs} ms)`);
      for (const c of r.checks.filter((c) => c.status === "fail")) console.log(`               - ${c.name}: ${c.message ?? ""}`);
      return r;
    });

    const finishedAt = new Date();
    const run: RunResult = {
      id,
      project: catalog.project,
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs: finishedAt.getTime() - startedAt.getTime(),
      trigger: process.env.GITHUB_EVENT_NAME ?? "local",
      commit: process.env.GITHUB_SHA?.slice(0, 7),
      environments: environments.map((e) => ({ name: e.name, label: e.label ?? e.name, baseUrl: e.baseUrl })),
      summary: summarize(results),
      results,
    };
    await mkdir(resultsDir, { recursive: true });
    const file = path.join(resultsDir, `run-${id}.json`);
    await writeFile(file, JSON.stringify(run, null, 2));
    const s = run.summary;
    console.log(`\n${s.passed}/${s.total} screens passed (${s.passRate}%), ${s.failed} failed, ${s.flaky} flaky. Saved ${path.relative(process.cwd(), file)}`);
    if (process.env.GITHUB_STEP_SUMMARY) {
      const rows = results
        .filter((r) => r.status === "fail")
        .map((r) => `| ${r.environment} | ${r.screen} | ${r.checks.find((c) => c.status === "fail")?.message?.replace(/\|/g, "\\|") ?? ""} |`);
      const md = [
        `## ${catalog.project}: ${s.passed}/${s.total} screens passed (${s.passRate}%)`,
        "",
        rows.length ? "| Environment | Screen | First failed check |\n|---|---|---|\n" + rows.join("\n") : "All screens passed.",
        "",
      ].join("\n");
      await appendFile(process.env.GITHUB_STEP_SUMMARY, md);
    }
    return s.failed > 0 && !values["exit-zero"] ? 1 : 0;
  } finally {
    await browser.close();
  }
}

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.error(`Robot error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(2);
  },
);
