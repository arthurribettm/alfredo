import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { upsertDailyCsv } from "../starter/src/spreadsheet.js";
import { summarize } from "../starter/src/summary.js";
import type { RunResult, ScreenResult } from "../starter/src/types.js";

function run(results: ScreenResult[]): RunResult {
  return { id: "r", project: "demo", startedAt: "2026-02-03T00:00:00.000Z", finishedAt: "2026-02-03T00:01:00.000Z", durationMs: 60_000,
    trigger: "test", environments: [], summary: summarize(results), results };
}

test("daily CSV export updates matching screen and environment rows", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "alfredo-csv-"));
  const entry = (status: ScreenResult["status"], environment = "dev"): ScreenResult => ({
    screen: "home", title: "Home, page", environment, url: "https://example.test", status, durationMs: 12, attempts: 1, flaky: false,
    checks: [], consoleErrors: [], failedRequests: [],
  });
  try {
    const first = await upsertDailyCsv(dir, run([entry("passed")]));
    await upsertDailyCsv(dir, run([entry("defect"), entry("passed", "qa")]));
    const lines = (await readFile(first, "utf8")).trim().split(/\r?\n/);
    assert.equal(lines.length, 3);
    assert.match(lines[1]!, /"defect"/);
    assert.match(lines[2]!, /"qa"/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
