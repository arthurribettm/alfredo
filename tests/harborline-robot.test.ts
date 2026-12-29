import assert from "node:assert/strict";
import { test } from "node:test";
import { Api, ServerError, SystemDown } from "../src/harborline/api.js";
import { runCheck, Unverifiable, type Check, type Observation, type Outcome } from "../src/harborline/check.js";
import { slowLimit, median } from "../src/harborline/checks/health.js";
import { isOrdered, readForm } from "../src/harborline/checks/lists.js";
import { roleFor } from "../src/harborline/checks/permissions.js";
import { compareReport } from "../src/harborline/checks/reports.js";
import { Trail } from "../src/harborline/checks/trail.js";
import { judge } from "../src/harborline/checks/validations.js";
import { buildFindings } from "../src/harborline/findings.js";
import { compare, decide } from "../src/harborline/report.js";
import { wordingChecks } from "../src/harborline/screens.js";

const bad: Observation = { expected: "10", observed: "11", path: "/orders/SO-00001" };
const check = (run: Check["run"], over: Partial<Check> = {}): Check =>
  ({ id: "calc.x", type: "calc", spec: "4", title: "rule", severity: "high", screen: "order-record", profile: "admin", run, ...over });
const sequence = (...answers: Observation[][]) => check(async () => answers.shift()!);

test("the evidence of two attempts decides the classification", async () => {
  assert.equal((await runCheck(sequence([]))).classification, "passed");
  assert.equal((await runCheck(sequence([bad], [bad]))).classification, "defect");
  assert.equal((await runCheck(sequence([bad], []))).classification, "unstable");
  assert.equal((await runCheck(check(async () => { throw new Unverifiable("ambiguous"); }))).classification, "needs-review");
  assert.equal((await runCheck(check(async () => { throw new TypeError("our bug"); }))).classification, "robot-error");
  assert.equal((await runCheck(check(async () => { throw new ServerError("/orders", "HTTP 500"); }))).classification, "defect");
  await assert.rejects(runCheck(check(async () => { throw new SystemDown("gone"); })), SystemDown);
});

test("a script written for another version is not reported as a defect", () => {
  // 4.3 renamed the label: a page that still shows the old one on 4.3 is doubtful, never a confirmed defect.
  const found = wordingChecks("customer-record", "4.3", ["Credit limit", "Sales rep"]);
  assert.ok(found.length > 0);
  assert.ok(found.every((c) => c.failureKind === "needs-review" || c.failureKind === "robot-error"));
  assert.deepEqual(wordingChecks("customer-record", "4.3", ["Credit line", "Sales rep"]), []);
});

const outcome = (id: string, screen: string, observations: Observation[], classification: Outcome["classification"] = "defect", severity: Check["severity"] = "high"): Outcome =>
  ({ check: { id, type: "calc", spec: "4", title: id, severity, screen, profile: "admin" }, classification, observations, count: observations.length, durationMs: 1 });

test("one problem seen on several screens and environments is one finding", () => {
  const findings = buildFindings([
    { environment: "production", outcomes: [outcome("a", "s1", [bad]), outcome("a", "s2", [bad])] },
    { environment: "staging", outcomes: [outcome("a", "s1", [bad, bad])] },
  ]);
  assert.equal(findings.length, 1);
  assert.deepEqual(findings[0]!.environments, ["production", "staging"]);
  assert.equal(findings[0]!.evidence.length, 3);
  assert.equal(findings[0]!.evidence[2]!.occurrences, 2);
});

test("a failing request is one finding whichever check ran into it", () => {
  const failure = (path: string): Observation => ({ expected: "ok", observed: "HTTP 503", path, aspect: path });
  const findings = buildFindings([{ environment: "staging", outcomes: [
    outcome("list.sort", "route-board", [failure("/route-board?sort=id")]),
    outcome("list.pagination", "route-board", [failure("/api/route-board?page=1")], "unstable"),
  ] }]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0]!.check, "server.failure");
  assert.equal(findings[0]!.classification, "defect");
});

test("comparison and decision follow the written rule", () => {
  const findings = buildFindings([
    { environment: "production", outcomes: [outcome("old", "s", [bad], "defect", "medium"), outcome("fixed", "s", [bad])] },
    { environment: "staging", outcomes: [outcome("old", "s", [bad], "defect", "medium"), outcome("new", "s", [bad], "defect", "medium")] },
  ]);
  const ran = ["production", "staging"];
  const comparison = compare(findings, ran);
  const names = (ids: string[]) => ids.map((id) => findings.find((f) => f.id === id)!.check);
  assert.deepEqual(names(comparison.newInStaging), ["new"]);
  assert.deepEqual(names(comparison.alreadyInProduction), ["old"]);
  assert.deepEqual(names(comparison.fixedInStaging), ["fixed"]);
  assert.equal(decide(findings, comparison, ran, false).value, "no-go");
  const onlyOld = findings.filter((f) => f.check === "old");
  assert.equal(decide(onlyOld, compare(onlyOld, ran), ran, false).value, "review");
  assert.equal(decide([], compare([], ran), ran, false).value, "go");
  assert.equal(decide([], compare([], ran), ran, true).value, "review");
});

test("a report column and its total are one problem", () => {
  const issues = compareReport(
    { key: "name", rows: new Map([["A", { total: 1000 }]]), money: ["total"], totals: ["total"] },
    [{ name: "A", total: 9 }], { total: 9 }, "/reports/x",
  );
  assert.deepEqual([...new Set(issues.map((i) => i.aspect))], ["column total"]);
});

test("small rules", () => {
  assert.equal(isOrdered(["9.50", "10.00"].map(Number), 1), true);
  assert.equal(isOrdered([10, 9.5], 1), false);
  assert.deepEqual(readForm('<form class="filters"><select name="status"><option value="">All</option><option value="Open">Open</option></select></form>').selects, [{ name: "status", values: ["Open"] }]);
  assert.equal(roleFor("/orders/SO-1/confirm"), "sales");
  assert.equal(roleFor("/purchase-orders/PO-1/approve"), "admin");
  assert.equal(judge({ label: "max", body: {}, accepted: true }, 200, {}, true), undefined);
  assert.equal(judge({ label: "over", body: {}, accepted: false }, 200, {}, true), "accepted");
  assert.equal(median([5, 1, 3]), 3);
  assert.equal(slowLimit(2), 1000);
  assert.equal(slowLimit(400), 2000);
});

test("a flow holds each reading against what it expects", () => {
  const trail = new Trail(new Api({ name: "production", baseUrl: "http://127.0.0.1:1" }, "admin"));
  trail.money("total", 1000, "10.00", "/x");
  trail.is("reserved", 0, 5, "/x", "released");
  trail.is("available", 9, 4, "/x", "released");
  assert.deepEqual(trail.observations.map((o) => o.aspect), ["released", "released"]);
});

test("a dropped session is signed in again, but not after it changed data", async (t) => {
  let session = 0;
  let valid = 0;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.endsWith("/api/login")) {
      valid = ++session;
      return new Response("{}", { headers: { "set-cookie": `s=${session}; Path=/` } });
    }
    return new Response("{}", { status: session === valid ? 200 : 401 });
  });
  const api = await Api.login({ name: "production", baseUrl: "http://x" }, "admin");
  const drop = () => { valid = 0; };
  drop();
  assert.equal((await api.send("GET", "/api/orders")).status, 200);
  await api.send("POST", "/api/orders/new", {});
  drop();
  await assert.rejects(api.send("GET", "/api/orders"), /had changed data/);
});
