import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { loadClean, loadCriterion, loadKey, score } from "../scripts/score.js";

const blind = () => readFileSync("results-blind/run.json");

test("the frozen blind run has not changed", () => {
  assert.equal(createHash("sha256").update(blind()).digest("hex"), "055f0cc70143fd0af1e4af44252d7db4e3f5ee8e6608acd89cf937ef84a76f60");
});

test("nothing under src/ can reach the answer key", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.[cm]?[jt]s$|\.json$/.test(f));
  assert.ok(files.length > 10);
  for (const file of files) {
    assert.doesNotMatch(readFileSync(path.join("src", file), "utf8"), /answer-key|eval\/|scripts\/score|harborline-(criterion|clean)/, file);
  }
});

test("the blind run scores 20 of 26, with 4 unplanted problems and nothing unexplained", () => {
  const result = score(JSON.parse(blind().toString()).findings, loadKey(), loadCriterion(), loadClean());
  assert.equal(result.found, 20);
  assert.deepEqual(result.missed, ["R04", "R06", "R07", "R11", "R18", "R20"]);
  assert.equal(result.unplanted.filter((p) => p.findings.length).length, 4);
  assert.deepEqual(result.unexplained, []);
});

test("a finding counts only when it is confirmed", () => {
  const findings = JSON.parse(blind().toString()).findings.map((f: object) => ({ ...f, classification: "needs-review" }));
  assert.equal(score(findings, loadKey(), loadCriterion(), loadClean()).found, 0);
});
