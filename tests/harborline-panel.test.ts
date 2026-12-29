import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildPage, situationOf, type Run } from "../scripts/panel/build.js";
import { headline, step } from "../scripts/panel/words.js";

const blind = JSON.parse(readFileSync("results-blind/run.json", "utf8")) as Run;

test("the panel answers the release question and gives every finding an address", () => {
  const html = buildPage(blind, blind);
  assert.match(html, /Can 4\.3 ship\? <strong>No\.<\/strong>/);
  for (const f of blind.findings) assert.ok(html.includes(`id="${f.id}"`), f.id);
  const count = (key: string) => blind.findings.filter((f) => situationOf(blind, f) === key).length;
  assert.deepEqual([count("new"), count("known"), count("fixed"), count("review")], [15, 20, 1, 1]);
  assert.match(html, /<strong>20 of 26<\/strong>/);
});

test("text from the system under test is escaped", () => {
  const hostile = structuredClone(blind);
  hostile.findings[0]!.title = "<img src=x onerror=alert(1)>";
  assert.ok(!buildPage(hostile, blind).includes("<img src=x"));
});

test("a finding is named by what broke, also when it has no phrase of its own", () => {
  for (const f of blind.findings) assert.doesNotMatch(headline(f), /: expected /, f.id);
  const unknown = { ...blind.findings[0]!, id: "F-new", title: "The rule" };
  assert.match(headline(unknown), /expected .*98589\.02, got .*104426\.52/);
  assert.ok(!headline(unknown).includes("The rule"));
});

test("every request in the steps is told in words", () => {
  for (const raw of blind.findings.flatMap((f) => f.evidence.flatMap((e) => e.steps))) {
    assert.doesNotMatch(step(raw).words, /^(GET|POST)|Send a request|undefined/, raw);
  }
  assert.equal(step('POST /api/purchase-orders/new {"supplierId":"S-021"}').words, "Create a purchase order for supplier S-021");
});
