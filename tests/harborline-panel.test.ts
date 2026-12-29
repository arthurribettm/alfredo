import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildPage, situationOf, type Run } from "../scripts/panel/build.js";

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
