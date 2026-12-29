import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { buildSite, situationOf, type Run } from "../scripts/panel/build.js";
import { headline, step } from "../scripts/panel/words.js";

const blind = JSON.parse(readFileSync("results-blind/run.json", "utf8")) as Run;
const site = buildSite(blind, blind);
const page = (name: string, pages = site) => pages.get(name)!;

test("the numbers, the verdict and Alfredo's words come from the run", () => {
  const count = (key: string) => blind.findings.filter((f) => situationOf(blind, f) === key).length;
  assert.deepEqual([count("new"), count("known"), count("fixed"), count("review")], [15, 20, 1, 1]);
  assert.match(page("index.html"), /Version 4\.3 cannot ship.*\n<p>I opened 108 screens\. 15 things that worked have stopped working, and 5 are serious\./);
  assert.match(page("pt/index.html"), /Abri 108 telas\. 15 coisas que funcionavam pararam de funcionar, e 5 são graves\./);
  assert.match(page("robot.html"), /I found 20 of the 26 defects/);
  assert.match(page("pt/robot.html"), /achei 20 dos 26 defeitos/);

  const one = structuredClone(blind);
  const serious = blind.findings.find((f) => f.severity === "high" && situationOf(blind, f) === "new")!;
  one.comparison.newInStaging = [serious.id];
  assert.match(page("index.html", buildSite(one, blind)), /I opened 108 screens\. 1 thing that worked has stopped working, and 1 is serious\./);
  assert.match(page("pt/index.html", buildSite(one, blind)), /1 coisa que funcionava parou de funcionar, e 1 é grave\./);

  one.comparison.newInStaging = [];
  one.decision.value = "go";
  assert.match(page("index.html", buildSite(one, blind)), /can ship.*\n<p>.*no new problem/);
  assert.match(page("pt/problems.html", buildSite(one, blind)), /A versão 4\.3 pode sair[\s\S]*Nenhum problema novo nesta rodada/);
});

test("every finding has its own page in both languages, and no link is broken", () => {
  for (const f of blind.findings) assert.ok(site.has(`problem-${f.id}.html`) && site.has(`pt/problem-${f.id}.html`), f.id);
  // Files build.ts copies next to the pages.
  const assets = new Set(["style.css", "alfredo.png"]);
  for (const [file, html] of site) {
    const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    for (const [, link] of html.matchAll(/ (?:href|src)="([^"]+)"/g)) {
      if (link!.startsWith("https://")) continue;
      const [target, anchor] = link!.split("#");
      if (!target) { assert.ok(ids.has(anchor), `${file}: #${anchor}`); continue; }
      const to = path.posix.join(path.posix.dirname(file), target);
      if (to.startsWith("screenshots/")) assert.ok(existsSync(path.join("results-blind", to)), `${file}: ${to}`);
      else assert.ok(site.has(to) || assets.has(to), `${file}: ${link}`);
    }
  }
});

test("no English is left in the Portuguese pages, unless it is marked as the system's own text", () => {
  const english = /\b(the|and|of|with|is|are|to|for|from|screen|problems?|should|showed|not|when|opens?)\b/i;
  for (const [file, html] of site) {
    if (!file.startsWith("pt/")) continue;
    assert.match(html, /<html lang="pt-BR">/);
    const own = html
      .replace(/<(script|style|code|pre)\b[\s\S]*?<\/\1>/g, " ")
      .replace(/<(\w+)[^>]*\slang="en"[^>]*>[\s\S]*?<\/\1>/g, " ");
    // What a person reads or a screen reader says.
    const spoken = [...own.matchAll(/ (?:alt|title|aria-label)="([^"]*)"/g)].map((m) => m[1]).concat(own.replace(/<[^>]+>/g, "\n").split("\n"));
    for (const line of spoken) assert.doesNotMatch(line!.replace(/(^|\s)\/\S+/g, " ").replace(/Alfredo on GitHub|Alfredo no GitHub|Harborline/g, ""), english, `${file}: ${line}`);
  }
});

test("text from the system under test is escaped", () => {
  const hostile = structuredClone(blind);
  const f = hostile.findings[0]!;
  f.title = "<img src=x onerror=alert(1)>";
  for (const e of f.evidence) e.observed = "<img src=y>";
  for (const html of buildSite(hostile, blind).values()) assert.doesNotMatch(html, /<img src=[xy]/);
});

test("a finding with no phrase of its own says what was expected and seen, in both languages", () => {
  for (const f of blind.findings) assert.doesNotMatch(headline(f), /: expected /, f.id);
  const unknown = { ...blind.findings[0]!, id: "F-new", title: "The rule" };
  assert.match(headline(unknown), /expected .*98589\.02, got .*104426\.52/);
  const next = structuredClone(blind);
  next.findings = [unknown];
  next.comparison = { newInStaging: ["F-new"], alreadyInProduction: [], fixedInStaging: [], developmentOnly: [] };
  const pages = buildSite(next, blind);
  assert.match(page("problem-F-new.html", pages), /<h1>[^<]*expected [^<]*98589\.02, got [^<]*104426\.52/);
  assert.match(page("pt/problem-F-new.html", pages), /<h1>[^<]*esperado [^<]*98589\.02, obtido [^<]*104426\.52/);
});

test("every request in the steps is told in words", () => {
  for (const raw of blind.findings.flatMap((f) => f.evidence.flatMap((e) => e.steps))) {
    assert.doesNotMatch(step(raw).words, /^(GET|POST)|Send a request|undefined/, raw);
  }
  assert.equal(step('POST /api/purchase-orders/new {"supplierId":"S-021"}').words, "Create a purchase order for supplier S-021");
});
