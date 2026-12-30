// Reads earlier runs and answers two questions: what changed, and where do the environments disagree?
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { RunResult, ScreenResult } from "./types.js";

export const failing = (r: ScreenResult): boolean => ["defect", "robot-error", "needs-review", "fail"].includes(r.status);
export const key = (r: ScreenResult): string => `${r.environment}|${r.screen}`;

/** Every run-*.json in the folder, newest first (ids are sortable timestamps). */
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
  return runs.sort((a, b) => b.id.localeCompare(a.id));
}

/** The latest result of each screen in each environment. Partial runs do not erase older answers. */
export function lastSeen(newestFirst: RunResult[]): Map<string, ScreenResult> {
  const seen = new Map<string, ScreenResult>();
  for (const run of newestFirst) {
    for (const r of run.results) if (r.status !== "not-run" && !seen.has(key(r))) seen.set(key(r), r);
  }
  return seen;
}

export function changes(run: RunResult, earlier: RunResult[]) {
  const before = lastSeen(earlier);
  const broken = run.results.filter(failing);
  return {
    newlyBroken: broken.filter((r) => !before.has(key(r)) || !failing(before.get(key(r))!)),
    stillBroken: broken.filter((r) => before.has(key(r)) && failing(before.get(key(r))!)),
    fixed: run.results.filter((r) => r.status !== "not-run" && !failing(r) && before.has(key(r)) && failing(before.get(key(r))!)),
  };
}

/** Screens that pass in one environment and fail in another, in the same run. */
export function environmentDifferences(run: RunResult) {
  return [...new Set(run.results.map((r) => r.screen))].flatMap((screen) => {
    const rows = run.results.filter((r) => r.screen === screen && r.status !== "not-run");
    const failedIn = rows.filter(failing).map((r) => r.environment);
    const passedIn = rows.filter((r) => !failing(r)).map((r) => r.environment);
    return failedIn.length && passedIn.length ? [{ screen, passedIn, failedIn }] : [];
  });
}
