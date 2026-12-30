import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { loadCatalog } from "../../starter/src/config.js";
import type { RunResult } from "../../starter/src/types.js";
import { renderRunPage } from "./render.js";

export async function loadRuns(resultsDir: string): Promise<RunResult[]> {
  let files: string[];
  try {
    files = await readdir(resultsDir);
  } catch {
    return [];
  }
  const runs: RunResult[] = [];
  for (const f of files.filter((f) => /^run-.+\.json$/.test(f))) {
    try {
      runs.push(JSON.parse(await readFile(path.join(resultsDir, f), "utf8")) as RunResult);
    } catch {
      console.warn(`Skipping unreadable ${f}`);
    }
  }
  // Newest first. Ids are sortable timestamps.
  return runs.sort((a, b) => b.id.localeCompare(a.id));
}

/**
 * Builds a static site:
 *   index.html            latest run
 *   runs/<id>.html        one page per retained run
 *   history/              run JSON files + screenshots, so the next build can restore them
 */
export async function buildDashboard(resultsDir: string, outDir: string, limit: number): Promise<RunResult[]> {
  const runs = (await loadRuns(resultsDir)).slice(0, limit);
  if (!runs.length) throw new Error(`No run-*.json found in ${resultsDir}. Run "npm run robot" first.`);

  await rm(outDir, { recursive: true, force: true });
  await mkdir(path.join(outDir, "runs"), { recursive: true });
  await mkdir(path.join(outDir, "history"), { recursive: true });
  await mkdir(path.join(outDir, "history"), { recursive: true });
  await cp(path.resolve("docs/assets/alfredo-icon.png"), path.join(outDir, "history/alfredo-icon.png")).catch(() => undefined);

  for (const run of runs) {
    const latest = run === runs[0];
    await writeFile(
      path.join(outDir, "runs", `${run.id}.html`),
      renderRunPage({ run, history: runs, assetBase: "../history/", runsBase: "", homeHref: "../index.html", isLatest: false }),
    );
    if (latest) {
      await writeFile(
        path.join(outDir, "index.html"),
        renderRunPage({ run, history: runs, assetBase: "history/", runsBase: "runs/", homeHref: "index.html", isLatest: true }),
      );
    }
    await writeFile(path.join(outDir, "history", `run-${run.id}.json`), JSON.stringify(run));
    const shots = path.join(resultsDir, "screenshots", run.id);
    await cp(shots, path.join(outDir, "history", "screenshots", run.id), { recursive: true }).catch(() => undefined);
  }
  await writeFile(
    path.join(outDir, "history", "index.json"),
    JSON.stringify({ runs: runs.map((r) => ({ id: r.id, screenshots: r.results.flatMap((x) => (x.screenshot ? [x.screenshot] : [])) })) }),
  );
  await writeFile(path.join(outDir, ".nojekyll"), "");
  return runs;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      results: { type: "string", default: "results" },
      out: { type: "string", default: "site" },
      limit: { type: "string" },
    },
  });
  const catalog = await loadCatalog().catch(() => undefined);
  const limit = Number(values.limit) || catalog?.settings.historyLimit || 14;
  const runs = await buildDashboard(path.resolve(values.results!), path.resolve(values.out!), limit);
  console.log(`Dashboard built: ${path.join(values.out!, "index.html")} (${runs.length} run${runs.length === 1 ? "" : "s"}, latest ${runs[0]!.id})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err: unknown) => {
    console.error(`Dashboard error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
