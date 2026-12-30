import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { restoreHistory } from "../scripts/restore-history.js";
import { roi } from "../scripts/roi.js";
import { aiReport, templateReport, userPrompt, type Failure } from "../scripts/triage.js";
import type { ScreenResult } from "../starter/src/types.js";

const failing: ScreenResult = {
  screen: "inventory",
  title: "Product list",
  environment: "server-b",
  url: "https://shop.test/inventory.html",
  status: "fail",
  durationMs: 1200,
  attempts: 2,
  flaky: false,
  checks: [
    { name: "page opens", status: "pass", message: "HTTP 200" },
    { name: "element: each product has its own image", status: "fail", message: '"src" is not unique' },
  ],
  consoleErrors: ["TypeError: x is undefined"],
  failedRequests: ["GET https://shop.test/api (HTTP 500)"],
};
const failure: Failure = { runId: "20260101-000000", project: "Demo", result: failing, environmentLabel: "Server B" };

test("template report has the sections a developer needs", () => {
  const md = templateReport(failure);
  for (const h of ["## Steps to reproduce", "## Expected result", "## Actual result", "## Evidence", "## Suspected cause (unverified)"]) {
    assert.ok(md.includes(h), h);
  }
  assert.match(md, /\*\*Severity:\*\* major/);
  assert.match(md, /"src" is not unique/);
  assert.match(md, /TypeError: x is undefined/);
});

test("the AI prompt contains the evidence", () => {
  const p = userPrompt(failure);
  assert.match(p, /Server B/);
  assert.match(p, /✗ element: each product has its own image/);
  assert.match(p, /HTTP 500/);
});

test("aiReport calls the Anthropic Messages API and returns the text", async () => {
  let seen: { url: string; headers: Record<string, string>; body: { model: string; system: string } } | undefined;
  const fakeFetch = (async (url: string, init: { headers: Record<string, string>; body: string }) => {
    seen = { url, headers: init.headers, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ content: [{ type: "text", text: "# Broken images" }] }), { status: 200 });
  }) as unknown as typeof fetch;
  const md = await aiReport(failure, "test-key", fakeFetch);
  assert.match(md, /# Broken images/);
  assert.match(md, /Draft written by Claude/);
  assert.equal(seen!.url, "https://api.anthropic.com/v1/messages");
  assert.equal(seen!.headers["x-api-key"], "test-key");
  assert.match(seen!.body.system, /senior QA engineer/);
});

test("aiReport throws on API errors so the caller can fall back to the template", async () => {
  const fakeFetch = (async () => new Response("nope", { status: 401 })) as unknown as typeof fetch;
  await assert.rejects(() => aiReport(failure, "bad", fakeFetch), /HTTP 401/);
});

test("restoreHistory downloads runs and screenshots, and ignores a missing site", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "alfredo-restore-"));
  try {
    const files: Record<string, string> = {
      "/history/index.json": JSON.stringify({ runs: [{ id: "20260101-000000", screenshots: ["screenshots/20260101-000000/a__x.png", "../evil.png"] }] }),
      "/history/run-20260101-000000.json": '{"id":"20260101-000000"}',
      "/history/screenshots/20260101-000000/a__x.png": "png-bytes",
    };
    const fakeFetch = (async (url: string) => {
      const body = files[new URL(url).pathname.replace("/alfredo", "")];
      return body === undefined ? new Response("", { status: 404 }) : new Response(body, { status: 200 });
    }) as unknown as typeof fetch;
    assert.equal(await restoreHistory("https://x.github.io/alfredo/", dir, fakeFetch), 1);
    assert.equal(await readFile(path.join(dir, "run-20260101-000000.json"), "utf8"), '{"id":"20260101-000000"}');
    assert.equal(await readFile(path.join(dir, "screenshots/20260101-000000/a__x.png"), "utf8"), "png-bytes");

    const none = (async () => new Response("", { status: 404 })) as unknown as typeof fetch;
    assert.equal(await restoreHistory("https://x.github.io/none", dir, none), 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("roi math", () => {
  const r = roi(3.5, 2, 25, 40, 46);
  assert.equal(r.hoursPerWeek, 7);
  assert.equal(r.hoursPerYear, 322);
  assert.equal(r.moneyPerYear, 8050);
  assert.ok(Math.abs(r.paybackWeeks! - 40 / 7) < 1e-9);
});
