import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import {
  LABELS,
  checkRegressions,
  classifyFailureLegacy,
  computeMetrics,
  formatReport,
  type CaseEvaluation,
  type EvalBaseline,
  type EvalDataset,
  type EvalLabel,
} from "../scripts/eval.js";

test("eval dataset has 24-30 unique cases covering every label with reasons", async () => {
  const dataset = JSON.parse(await readFile(path.resolve("eval/cases.json"), "utf8")) as EvalDataset;
  const baseline = JSON.parse(await readFile(path.resolve("eval/baseline.json"), "utf8")) as EvalBaseline;

  assert.ok(dataset.cases.length >= 24 && dataset.cases.length <= 30, `expected 24-30 cases, got ${dataset.cases.length}`);

  const ids = new Set<string>();
  const labelsSeen = new Set<EvalLabel>();
  for (const c of dataset.cases) {
    assert.ok(!ids.has(c.id), `duplicate case id "${c.id}"`);
    ids.add(c.id);
    assert.ok(LABELS.includes(c.expected), `unknown expected label "${c.expected}"`);
    labelsSeen.add(c.expected);
    assert.ok(c.reason.trim().length > 10, `case "${c.id}" needs a reason`);
  }

  for (const label of LABELS) {
    assert.ok(labelsSeen.has(label), `missing label "${label}" in eval dataset`);
  }

  assert.equal(baseline.maxHiddenDefects, 0);
  for (const id of baseline.passingCases) {
    assert.ok(ids.has(id), `baseline references unknown case "${id}"`);
  }
});

test("legacy keyword rule hides defects whose messages contain robot keywords", () => {
  assert.equal(
    classifyFailureLegacy([
      { name: "element: #status", status: "fail", message: 'expected text "Total", found "Gateway timeout"' },
    ]),
    "robot-error",
  );
  assert.equal(
    classifyFailureLegacy([
      { name: "no console errors", status: "fail", message: "1 error(s), first: SyntaxError: Unexpected token '<'" },
    ]),
    "robot-error",
  );
  assert.equal(
    classifyFailureLegacy([{ name: "page opens", status: "fail", message: "HTTP 500" }]),
    "defect",
  );
});

test("computeMetrics counts accuracy, matrix cells, and hidden defects separately", () => {
  const sample: CaseEvaluation[] = [
    { id: "a", description: "a", expected: "passed", reason: "ok", actual: "passed", legacy: "passed", attempts: 1, durationMs: 10, failedChecks: [] },
    { id: "b", description: "b", expected: "defect", reason: "bug", actual: "needs-review", legacy: "robot-error", attempts: 2, durationMs: 20, failedChecks: [{ name: "step: click #x", message: "Timeout 400ms exceeded", failureKind: "needs-review" }] },
    { id: "c", description: "c", expected: "defect", reason: "bug2", actual: "defect", legacy: "defect", attempts: 2, durationMs: 20, failedChecks: [{ name: "page opens", message: "HTTP 500", failureKind: "defect" }] },
  ];

  const current = computeMetrics(sample, (s) => s.actual);
  const legacy = computeMetrics(sample, (s) => s.legacy);

  assert.equal(current.correct, 2);
  assert.equal(current.hiddenDefects, 0);
  assert.equal(current.defectsVisible, 2);
  assert.equal(current.matrix.defect["needs-review"], 1);

  assert.equal(legacy.correct, 2);
  assert.equal(legacy.hiddenDefects, 1);
  assert.equal(legacy.defectsVisible, 1);
  assert.equal(legacy.matrix.defect["robot-error"], 1);

  const report = formatReport(sample, current, legacy);
  assert.match(report, /hidden defects \(defect -> robot-error\): 0/);
  assert.match(report, /\[HIDDEN DEFECT\]/);
});

test("checkRegressions fails on regressed baseline cases or any hidden defect, and allows improvements", () => {
  const baseline: EvalBaseline = {
    description: "test",
    maxHiddenDefects: 0,
    passingCases: ["a", "c"],
  };

  const healthy: CaseEvaluation[] = [
    { id: "a", description: "a", expected: "passed", reason: "ok", actual: "passed", legacy: "passed", attempts: 1, durationMs: 10, failedChecks: [] },
    { id: "b", description: "b", expected: "defect", reason: "bug", actual: "defect", legacy: "robot-error", attempts: 2, durationMs: 20, failedChecks: [] },
    { id: "c", description: "c", expected: "defect", reason: "bug2", actual: "defect", legacy: "defect", attempts: 2, durationMs: 20, failedChecks: [] },
  ];
  const okReport = checkRegressions(healthy, baseline);
  assert.equal(okReport.ok, true);
  assert.deepEqual(okReport.improvedCases, ["b"]);

  const regressed: CaseEvaluation[] = [
    { ...healthy[0]!, actual: "needs-review" },
    healthy[1]!,
    healthy[2]!,
  ];
  const regressedReport = checkRegressions(regressed, baseline);
  assert.equal(regressedReport.ok, false);
  assert.equal(regressedReport.regressedCases.length, 1);
  assert.equal(regressedReport.regressedCases[0]!.id, "a");

  const hiddenDefect: CaseEvaluation[] = [
    healthy[0]!,
    { ...healthy[1]!, actual: "robot-error" },
    healthy[2]!,
  ];
  const hiddenReport = checkRegressions(hiddenDefect, baseline);
  assert.equal(hiddenReport.ok, false);
  assert.equal(hiddenReport.hiddenDefectCases.length, 1);
  assert.equal(hiddenReport.hiddenDefectCases[0]!.id, "b");
});
