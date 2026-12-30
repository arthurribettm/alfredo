import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { buildDashboard } from "../src/dashboard/build.js";
import { esc, fmtDuration, renderRunPage } from "../src/dashboard/render.js";
import { summarize } from "../starter/src/summary.js";
import type { RunResult, ScreenResult } from "../starter/src/types.js";
import { writeFile, mkdir } from "node:fs/promises";

function result(over: Partial<ScreenResult>): ScreenResult {
  return {
    screen: "home",
    title: "Home",
    environment: "a",
    url: "https://a.test/",
    status: "pass",
    durationMs: 100,
    attempts: 1,
    flaky: false,
    checks: [{ name: "page opens", status: "pass" }],
    consoleErrors: [],
    failedRequests: [],
    ...over,
  };
}

function run(id: string, results: ScreenResult[]): RunResult {
  return {
    id,
    project: "Test <project>",
    startedAt: "2026-01-02T03:04:05.000Z",
    finishedAt: "2026-01-02T03:05:05.000Z",
    durationMs: 60_000,
    trigger: "schedule",
    environments: [{ name: "a", label: "Server A", baseUrl: "https://a.test" }],
    summary: summarize(results),
    results,
  };
}

test("summarize counts passes, failures, flakes and pass rate", () => {
  const s = summarize([
    result({}),
    result({ screen: "x", status: "fail", checks: [{ name: "c", status: "fail" }] }),
    result({ screen: "y", flaky: true }),
  ]);
  assert.equal(s.total, 3);
  assert.equal(s.passed, 2);
  assert.equal(s.failed, 1);
  assert.equal(s.flaky, 1);
  assert.equal(s.passRate, 66.7);
});

test("needs-review failures remain visible in summary and dashboard", () => {
  const pending = result({ status: "needs-review", checks: [{ name: "step", status: "fail", message: "Timeout" }] });
  const r = run("review", [pending]);
  assert.equal(r.summary.failed, 1);
  assert.equal(r.summary.needsReview, 1);
  const html = renderRunPage({ run: r, history: [r], assetBase: "", runsBase: "", homeHref: "", isLatest: true });
  assert.match(html, /class="pill review">NEEDS REVIEW/);
  assert.match(html, /aria-label="Status legend"/);
  assert.match(html, /Timeout/);
  assert.doesNotMatch(html, /All screens passing/);
});

test("esc and fmtDuration", () => {
  assert.equal(esc(`<a href="x">&</a>`), "&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;");
  assert.equal(fmtDuration(450), "450 ms");
  assert.equal(fmtDuration(83_000), "1 min 23 s");
});

test("the run page shows failures with their messages and escapes content", () => {
  const failing = result({
    screen: "cart",
    title: "Cart <b>",
    status: "fail",
    checks: [{ name: "element: #checkout", status: "fail", message: "expected <1> found 0" }],
    screenshot: "screenshots/r1/a__cart.png",
  });
  const r = run("r1", [result({}), failing]);
  const html = renderRunPage({ run: r, history: [r], assetBase: "history/", runsBase: "runs/", homeHref: "index.html", isLatest: true });
  assert.match(html, /1 screen failing/);
  assert.match(html, /Cart &lt;b&gt;/);
  assert.match(html, /expected &lt;1&gt; found 0/);
  assert.match(html, /src="history\/screenshots\/r1\/a__cart\.png"/);
  assert.doesNotMatch(html, /<b>/);
  assert.match(html, /Test &lt;project&gt;/);
});

test("an all-green run says so", () => {
  const r = run("r2", [result({})]);
  const html = renderRunPage({ run: r, history: [r], assetBase: "", runsBase: "", homeHref: "", isLatest: true });
  assert.match(html, /All screens passing/);
  assert.match(html, /No failures in this run/);
});

test("buildDashboard keeps only the last N runs and writes history for the next build", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "alfredo-dash-"));
  try {
    const results = path.join(dir, "results");
    await mkdir(path.join(results, "screenshots", "20260103-000000"), { recursive: true });
    await writeFile(path.join(results, "screenshots", "20260103-000000", "a__home.png"), "png");
    for (const id of ["20260101-000000", "20260102-000000", "20260103-000000"]) {
      const failing = id === "20260103-000000";
      const r = run(id, [failing ? result({ status: "fail", checks: [{ name: "x", status: "fail" }], screenshot: `screenshots/${id}/a__home.png` }) : result({})]);
      await writeFile(path.join(results, `run-${id}.json`), JSON.stringify(r));
    }
    const site = path.join(dir, "site");
    const runs = await buildDashboard(results, site, 2);
    assert.deepEqual(runs.map((r) => r.id), ["20260103-000000", "20260102-000000"]);
    assert.ok((await readdir(path.join(site, "runs"))).includes("20260102-000000.html"));
    assert.ok(!(await readdir(path.join(site, "runs"))).includes("20260101-000000.html"));
    const index = JSON.parse(await readFile(path.join(site, "history", "index.json"), "utf8"));
    assert.equal(index.runs.length, 2);
    assert.deepEqual(index.runs[0].screenshots, ["screenshots/20260103-000000/a__home.png"]);
    assert.ok((await readFile(path.join(site, "index.html"), "utf8")).includes("1 screen failing"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
