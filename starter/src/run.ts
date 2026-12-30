import { existsSync } from "node:fs";
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { loadCatalog, resolveUrl, screensFor, selectScreens } from "./config.js";
import { changes, environmentDifferences, failing, lastSeen, loadRuns } from "./compare.js";
import { renderRunPage } from "./report.js";
import { loginOnce, runScreen, withLock, type RunContext } from "./runner.js";
import { summarize } from "./summary.js";
import type { Environment, RunResult, Screen, ScreenResult } from "./types.js";

const HELP = `Alfredo robot

Usage: tsx src/run.ts [options]

  --config <file>     Catalog file (default: screens.config.json, or $ALFREDO_CONFIG)
  --env <names>       Comma-separated environments (default: all without "onDemand")
  --screen <names>    Comma-separated screens to run (default: all)
  --module <names>    Comma-separated modules to run (default: all)
  --failed            Only what failed the last time it ran
  --concurrency <n>   Screens at the same time (default: settings.concurrency)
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
  // Passwords for "env:NAME" values. Variables already set in the shell win.
  if (existsSync(".env")) process.loadEnvFile(".env");

  const { values } = parseArgs({
    options: {
      config: { type: "string" },
      env: { type: "string" },
      screen: { type: "string" },
      module: { type: "string" },
      failed: { type: "boolean", default: false },
      concurrency: { type: "string" },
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
  const wantedModules = (values.module ?? process.env.ALFREDO_MODULE)?.split(",").map((s) => s.trim());
  for (const n of wantedEnvs ?? []) {
    if (!catalog.environments.some((e) => e.name === n)) throw new Error(`Unknown environment "${n}"`);
  }
  const selected = selectScreens(catalog, { modules: wantedModules, screens: wantedScreens });

  const environments = catalog.environments.filter((e) => wantedEnvs ? wantedEnvs.includes(e.name) : !e.onDemand || values.failed);
  const tasks: { env: Environment; screen: Screen; notRun: boolean }[] = [];
  for (const env of environments) {
    const applicable = new Set(screensFor(catalog, env).map((s) => s.name));
    for (const screen of selected) tasks.push({ env, screen, notRun: !applicable.has(screen.name) });
  }
  if (!tasks.length) throw new Error("Nothing to run: the filters matched no screen.");

  const resultsDir = path.resolve(values.out ?? "results");
  const earlier = await loadRuns(resultsDir);
  if (values.failed) {
    if (!earlier.length) throw new Error("No earlier run to read failures from. Run everything once first.");
    const before = lastSeen(earlier);
    const again = tasks.filter((t) => {
      const last = before.get(`${t.env.name}|${t.screen.name}`);
      return !t.notRun && last && failing(last);
    });
    if (!again.length) {
      console.log("Nothing failed the last time. Nothing to run.");
      return 0;
    }
    tasks.splice(0, tasks.length, ...again);
  }
  const id = runId();
  const startedAt = new Date();
  const concurrency = Number(values.concurrency ?? process.env.ALFREDO_CONCURRENCY) || catalog.settings.concurrency;
  const headed = values.headed || process.env.ALFREDO_HEADED === "1";

  console.log(`Alfredo run ${id}: ${tasks.length} screen checks, ${environments.length} environment(s), concurrency ${concurrency}`);
  const browser = await chromium.launch({ headless: !headed });
  try {
    const ctx: RunContext = { browser, catalog, resultsDir, runId: id };

    // Log in once per environment that has at least one screen needing it.
    const states = new Map<string, Awaited<ReturnType<typeof loginOnce>>>();
    for (const env of environments) {
      if (tasks.some((t) => t.env === env && !t.notRun && t.screen.login)) {
        states.set(env.name, await loginOnce(browser, catalog, env));
        console.log(`  logged in to ${env.name}`);
      }
    }

    const results: ScreenResult[] = await pool(tasks, concurrency, async ({ env, screen, notRun }) => {
      if (notRun) return {
        screen: screen.name, title: screen.title ?? screen.name, environment: env.name,
        url: resolveUrl(env, screen.path), status: "not-run", durationMs: 0, attempts: 0, flaky: false,
        checks: [], consoleErrors: [], failedRequests: [],
      };
      const r = await withLock(screen.lock, () => runScreen(ctx, env, screen, states.get(env.name)));
      const mark = r.status === "passed" ? "PASSED" : r.status === "flaky" ? "FLAKY" : r.status.toUpperCase();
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
      environments: environments.filter((e) => tasks.some((t) => t.env === e)).map((e) => ({ name: e.name, label: e.label ?? e.name, baseUrl: e.baseUrl })),
      summary: summarize(results),
      results,
    };
    await mkdir(resultsDir, { recursive: true });
    const file = path.join(resultsDir, `run-${id}.json`);
    await writeFile(file, JSON.stringify(run, null, 2));
    const s = run.summary;
    console.log(`\n${formatSummary(run)} Saved ${path.relative(process.cwd(), file)}`);
    if (earlier.length) {
      const c = changes(run, earlier);
      console.log(`Since the last run: ${c.newlyBroken.length} newly broken, ${c.stillBroken.length} still broken, ${c.fixed.length} fixed`);
    }
    for (const d of environmentDifferences(run)) console.log(`Differs: ${d.screen} passes in ${d.passedIn.join(", ")} and fails in ${d.failedIn.join(", ")}`);
    const report = path.join(resultsDir, "report.html");
    await writeFile(report, renderRunPage({ run, history: [run, ...earlier].slice(0, catalog.settings.historyLimit), assetBase: "" }));
    console.log(`Report: ${path.relative(process.cwd(), report)}`);
    await upsertDailyCsv(resultsDir, run);
    // The result of the run decides the exit code, not the chat.
    await sendSummary(run).catch((err: unknown) => console.error(`Summary not sent: ${(err as Error).message}`));
    if (process.env.GITHUB_STEP_SUMMARY) {
      const rows = results
        .filter((r) => r.status === "defect" || r.status === "robot-error" || r.status === "needs-review")
        .map((r) => `| ${r.environment} | ${r.screen} | ${r.checks.find((c) => c.status === "fail")?.message?.replace(/\|/g, "\\|") ?? ""} |`);
      const md = [
        `## ${catalog.project}: ${s.passed}/${s.total} screens passed (${s.passRate}%)`,
        "",
        rows.length ? "| Environment | Screen | First failed check |\n|---|---|---|\n" + rows.join("\n") : "All screens passed.",
        "",
      ].join("\n");
      await appendFile(process.env.GITHUB_STEP_SUMMARY, md);
    }
    if (values["exit-zero"]) return 0;
    if (s.defect > 0 || (s.needsReview ?? 0) > 0) return 1;
    if (s.robotError > 0) return 2;
    return 0;
  } finally {
    await browser.close();
  }
}

import { formatSummary, sendSummary } from "./summary.js";
import { upsertDailyCsv } from "./spreadsheet.js";

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.error(`Robot error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(2);
  },
);
