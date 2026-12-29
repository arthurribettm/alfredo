/**
 * `npm run dashboard [-- --run results/harborline/run.json]`: run.json to a static page in site/.
 * Lives outside src/ because "How good is the robot?" scores the blind run against the answer key.
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { ENVIRONMENTS, RELEASE_NOTES } from "../../demo-app/src/versions.js";
import { loadClean, loadCriterion, loadKey, score } from "../score.js";
import { headline, step } from "./words.js";

const ENVS = ["production", "staging", "development"] as const;
type Env = (typeof ENVS)[number];

interface Evidence { environment: Env; screen: string; profile: string; expected: string; observed: string; path: string; steps: string[]; screenshot?: string }
interface Finding { id: string; check: string; title: string; spec: string; severity: string; classification: string; environments: Env[]; evidence: (Evidence & { aspect?: string })[] }
export interface Run {
  formatVersion: number;
  generatedAt: string;
  durationMs: number;
  environments: { name: Env; version: string }[];
  screens: { id: string; module: string; results: Partial<Record<Env, { status: string; path: string }>> }[];
  checks: { id: string; title: string; screen: string; results: Partial<Record<Env, { classification: string }>> }[];
  findings: Finding[];
  comparison: { newInStaging: string[]; alreadyInProduction: string[]; fixedInStaging: string[]; developmentOnly: string[] };
  decision: { value: "go" | "no-go" | "review" };
}

/** Why the blind run missed each one, from reading the robot's code against the seeded data. */
const MISS_REASONS: Record<string, string> = {
  R04: "Its order-to-delivery test ships an order with one line. The defect needs three lines or more.",
  R06: "The customer it picked pays in 15 days, so the due date never crosses into another month, which is when the date comes out a day early.",
  R07: "It checks branch limits on lists, search and one report. The ageing report was only recalculated as an administrator, who sees every branch anyway.",
  R11: "It opens one record per screen. The supplier it opened has notes, and the defect only hits suppliers without notes.",
  R18: "The orders shipped exactly 31 days ago belong to a branch its sales user cannot see, so it tried a much older order, which is refused even with the defect.",
  R20: "It tries one delivery that is too heavy for a vehicle, never several deliveries adding up on the same day.",
};

const esc = (value: unknown) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const sentence = (id: string) => esc(id.charAt(0).toUpperCase() + id.slice(1).replace(/-/g, " "));
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const rank: Record<string, number> = { high: 0, medium: 1, low: 2 };

export type Situation = "new" | "known" | "review" | "development" | "fixed";
const GROUPS: { key: Situation; title: string; note?: string }[] = [
  { key: "new", title: "Broke in 4.3" },
  { key: "known", title: "Already broken in production" },
  { key: "review", title: "Needs a person to decide" },
  { key: "development", title: "Only in 4.4, the development build" },
  { key: "fixed", title: "Fixed in 4.3" },
];

export function situationOf(run: Run, finding: Finding): Situation {
  const { comparison: c } = run;
  if (c.newInStaging.includes(finding.id)) return "new";
  if (c.alreadyInProduction.includes(finding.id)) return "known";
  if (c.fixedInStaging.includes(finding.id)) return "fixed";
  if (finding.classification === "needs-review" || finding.classification === "robot-error") return "review";
  if (c.developmentOnly.includes(finding.id)) return "development";
  return "review";
}

/** The evidence to lead with: staging if the finding is there, since that is the release in question. */
const lead = (f: Finding) => f.evidence.find((e) => e.environment === "staging") ?? f.evidence[0]!;

export function buildPage(run: Run, blind: Run): string {
  if (run.formatVersion !== 1) throw new Error(`run.json format ${run.formatVersion}; this page reads 1`);
  const moduleOf = new Map(run.screens.map((s) => [s.id, s.module]));
  const modules = [...new Set(run.screens.map((s) => s.module))];
  const findings = [...run.findings].sort((a, b) => (rank[a.severity] ?? 3) - (rank[b.severity] ?? 3) || headline(a).localeCompare(headline(b)));
  const groups = GROUPS.map((g) => ({ ...g, items: findings.filter((f) => situationOf(run, f) === g.key) }));
  const size = (key: Situation) => groups.find((g) => g.key === key)!.items.length;
  const modulesOf = (f: Finding) => [...new Set(f.evidence.map((e) => moduleOf.get(e.screen) ?? "home"))];

  const broke = groups[0]!.items;
  const high = broke.filter((f) => f.severity === "high").length;
  const value = run.decision.value;
  const answer = value === "no-go" ? "No." : value === "go" ? "Yes." : "Not yet.";
  const reason = broke.length
    ? `${count(broke.length, "thing")} that work${broke.length === 1 ? "s" : ""} in production ${broke.length === 1 ? "is" : "are"} broken in 4.3, ${high} of them serious.`
    : value === "go" ? "No new problem was found in 4.3." : "The run has open questions or did not cover everything.";
  const notes = RELEASE_NOTES.find((n) => n.version === ENVIRONMENTS.staging.version)?.changes ?? [];

  const worst = broke.slice(0, 3).map((f) => `<li><a href="#${f.id}">${esc(headline(f))}</a></li>`).join("");
  const tally = [
    ["new", "new in 4.3", size("new")],
    ["known", "already in production", size("known")],
    ["fixed", "fixed in 4.3", size("fixed")],
  ] as const;

  const row = (f: Finding, key: Situation) => {
    const e = lead(f);
    return `<li data-env="${f.environments.join(" ")}" data-module="${modulesOf(f).join(" ")}" data-situation="${key}">
<a href="#${f.id}"><span class="sev sev-${esc(f.severity)}">${esc(f.severity)}</span>
<span class="what"><strong>${esc(headline(f))}</strong><span class="got">Expected ${esc(clip(e.expected, 70))}</span><span class="got">Got <b>${esc(clip(e.observed, 70))}</b></span></span>
<span class="where">${sentence(moduleOf.get(e.screen) ?? "home")}<span>${esc(f.environments.join(", "))}</span></span></a></li>`;
  };

  const list = groups.filter((g) => g.items.length).map((g) => `<section class="group" aria-labelledby="g-${g.key}">
<h3 id="g-${g.key}">${g.title} <span class="n">${g.items.length}</span></h3>
<ul class="rows">${g.items.map((f) => row(f, g.key)).join("\n")}</ul>
</section>`).join("\n");

  const detail = (f: Finding) => {
    const key = situationOf(run, f);
    // The same contradiction in several environments is one block.
    const same = new Map<string, Evidence[]>();
    for (const e of f.evidence) {
      const id = `${e.screen} ${e.expected} ${e.observed}`;
      same.set(id, [...(same.get(id) ?? []), e]);
    }
    const all = [...same.values()].sort((a, b) => Number(b.some((e) => e.environment === "staging")) - Number(a.some((e) => e.environment === "staging")));
    const block = (items: Evidence[]) => {
      const e = items.find((x) => x.environment === "staging") ?? items[0]!;
      const envs = [...new Set(items.map((x) => x.environment))];
      const shot = e.screenshot ? `<figure><a href="${esc(e.screenshot)}"><img src="${esc(e.screenshot)}" alt="${sentence(e.screen)} screen in ${e.environment}" loading="lazy"></a><figcaption>${sentence(e.screen)} in ${e.environment}, as the robot saw it. Open the image to see it full size.</figcaption></figure>` : "";
      return `<div class="evidence">
<h3>${sentence(e.screen)} <span>${esc(envs.join(", "))}</span></h3>
<dl class="versus"><div><dt>Expected</dt><dd>${esc(e.expected)}</dd></div><div class="bad"><dt>Got</dt><dd>${esc(e.observed)}</dd></div></dl>
<p>Signed in as <strong>${esc(e.profile)}</strong>. Page <code>${esc(e.path)}</code></p>
<h4>Steps</h4><ol>${e.steps.map((raw) => { const { words, call } = step(raw); return `<li>${esc(words)}${call ? `<details class="call"><summary>Request</summary><code>${esc(call)}</code></details>` : ""}</li>`; }).join("")}</ol>
${shot}</div>`;
    };
    const rest = all.slice(1);
    return `<article class="finding" id="${f.id}" tabindex="-1" aria-labelledby="h-${f.id}">
<p class="back"><a href="#findings">Back to all findings</a></p>
<h2 id="h-${f.id}">${esc(headline(f))}</h2>
<p class="rule"><strong>Rule</strong> ${esc(f.title)}</p>
<p class="facts"><span class="sev sev-${esc(f.severity)}">${esc(f.severity)}</span> ${GROUPS.find((g) => g.key === key)!.title}. Seen in ${esc(f.environments.join(", "))}. Section ${esc(f.spec)} of the specification. <span class="id">${f.id}</span></p>
${block(all[0]!)}
${rest.length ? `<details><summary>${count(rest.length, "more place")} where this shows</summary>${rest.map(block).join("")}</details>` : ""}
</article>`;
  };

  // Coverage: every screen in every environment, with the findings that touch it.
  const touching = new Map<string, Set<string>>();
  const touch = (screen: string, env: Env, id: string) => {
    const key = `${screen} ${env}`;
    touching.set(key, (touching.get(key) ?? new Set()).add(id));
  };
  for (const f of run.findings) for (const e of f.evidence) touch(e.screen, e.environment, f.id);
  for (const check of run.checks) {
    for (const f of run.findings.filter((x) => x.check === check.id)) {
      for (const env of f.environments) if (check.results[env] && check.results[env]!.classification !== "passed") touch(check.screen, env, f.id);
    }
  }
  const stateOf = (screen: Run["screens"][number], env: Env) => {
    const result = screen.results[env];
    const ids = [...(touching.get(`${screen.id} ${env}`) ?? [])];
    const confirmed = ids.filter((id) => ["defect", "unstable"].includes(run.findings.find((f) => f.id === id)!.classification));
    if (!result) return { state: "none", text: "not run", ids };
    if (confirmed.length || result.status === "defect") return { state: "bad", text: confirmed.length ? count(confirmed.length, "problem") : "did not open", ids };
    if (ids.length || (result.status !== "passed" && result.status !== "flaky")) return { state: "maybe", text: "to review", ids };
    return { state: "ok", text: "ok", ids };
  };
  const titleOf = new Map(run.findings.map((f) => [f.id, headline(f)]));
  const link = (id: string, text: string) => `<a href="#${id}" aria-label="${esc(`${text}: ${titleOf.get(id)}`)}">${text}</a>`;
  // One link per finding, so that none is reachable only from the list.
  const cell = ({ ids, text }: { ids: string[]; text: string }) =>
    ids.length > 1 ? `${text} ${ids.map((id, i) => link(id, String(i + 1))).join(" ")}` : ids.length ? link(ids[0]!, text) : text;
  const coverage = modules.map((module) => {
    const screens = run.screens.filter((s) => s.module === module);
    const states = screens.map((s) => ({ screen: s, cells: ENVS.map((env) => stateOf(s, env)) }));
    const flagged = states.filter((s) => s.cells.some((c) => c.state === "bad" || c.state === "maybe")).length;
    const pixels = ENVS.map((env, i) => `<span class="pixels" data-label="${env}">${states.map((s) => `<i class="${s.cells[i]!.state}"></i>`).join("")}</span>`).join("");
    const rows = states.map(({ screen, cells }) => `<tr><th scope="row">${sentence(screen.id)}</th>${cells.map((c) => `<td class="${c.state}">${cell(c)}</td>`).join("")}</tr>`).join("");
    return `<details class="module" data-module="${module}"><summary><span class="name">${sentence(module)}</span><span class="of">${flagged ? `${flagged} of ${screens.length} screens flagged` : `${count(screens.length, "screen")}, all ok`}</span><span class="strip" aria-hidden="true">${pixels}</span></summary>
<table><thead><tr><th scope="col">Screen</th>${ENVS.map((env) => `<th scope="col">${env}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></details>`;
  }).join("\n");

  const key = loadKey();
  const criterion = loadCriterion();
  const result = score(blind.findings, key, criterion, loadClean());
  const shown = new Set(run.findings.map((f) => f.id));
  const unplanted = result.unplanted.filter((p) => p.findings.length);
  const misses = result.defects.filter((d) => !d.found).map((d) => `<li><h4>${esc(d.defect.description)}</h4><p>${esc(MISS_REASONS[d.defect.id] ?? "Not analysed.")}</p></li>`).join("");
  const extras = unplanted.map((p) => {
    const id = p.findings.find((x) => shown.has(x));
    return `<li>${id ? `<a href="#${id}">${esc(p.title)}</a>` : esc(p.title)}</li>`;
  }).join("");
  const squares = result.defects.map((d) => `<i class="${d.found ? "hit" : "miss"}" title="${d.defect.id} ${d.found ? "found" : "missed"}"></i>`).join("");

  const option = (v: string, label = v) => `<option value="${v}">${label}</option>`;
  const day = new Date(run.generatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Can Harborline 4.3 ship? Alfredo's release check</title>
<link rel="icon" href="alfredo.png">
<link rel="stylesheet" href="style.css">
<script src="app.js" defer></script>
</head>
<body>
<a class="skip" href="#main">Skip to the content</a>
<header class="top">
<a class="brand" href="#verdict"><img src="alfredo.png" alt="" width="32" height="32">Alfredo</a>
<nav aria-label="Sections"><a href="#findings">Findings</a><a href="#coverage">Coverage</a><a href="#robot">The robot</a></nav>
</header>
<main id="main">
<div id="overview">
<section class="verdict verdict-${value}" id="verdict" aria-labelledby="h-verdict">
<div class="answer">
<h1 id="h-verdict">Can 4.3 ship? <strong>${answer}</strong></h1>
<p class="reason">${reason}</p>
<p class="context">Harborline is a made-up wholesale system. Alfredo, a test robot, checked it on ${day}.</p>
<div class="proof"><a href="#robot">The same robot found ${result.found} of ${result.defects.length} planted defects in a blind test</a><span class="squares" aria-hidden="true">${squares}</span></div>
</div>
<div class="change">
<h2>From production to staging</h2>
<ul class="tally">${tally.map(([k, label, n]) => `<li class="t-${k}"><b>${n}</b> ${label}</li>`).join("")}</ul>
${worst ? `<h3>Worst of the new ones</h3><ul class="worst">${worst}</ul>` : ""}
${notes.length ? `<details><summary>What 4.3 was meant to change</summary><ul>${notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></details>` : ""}
</div>
</section>

<section id="findings" aria-labelledby="h-findings">
<h2 id="h-findings">What is broken</h2>
<form class="filters" aria-label="Filter the findings">
<label>Environment<select name="env">${option("", "All")}${ENVS.map((e) => option(e)).join("")}</select></label>
<label>Module<select name="module">${option("", "All")}${modules.map((m) => option(m, sentence(m))).join("")}</select></label>
<label>Situation<select name="situation">${option("", "All")}${groups.filter((g) => g.items.length).map((g) => option(g.key, g.title)).join("")}</select></label>
<button type="reset">Clear</button>
<p role="status" id="shown">${count(run.findings.length, "finding")}</p>
</form>
<p class="empty" hidden>Nothing matches these filters. Clear them to see every finding.</p>
${list}
</section>

<section id="coverage" aria-labelledby="h-coverage">
<h2 id="h-coverage">What was checked</h2>
<p>${run.screens.length} screens in three environments. One square per screen; red has a problem, amber needs a person. Open a module to see each screen.</p>
<p class="legend"><span><i class="ok"></i> ok</span><span><i class="bad"></i> problem</span><span><i class="maybe"></i> to review</span><span>Rows: production, staging, development</span></p>
${coverage}
</section>

<section id="robot" class="robot" aria-labelledby="h-robot">
<h2 id="h-robot">How good is the robot?</h2>
<p class="claim">In a blind run it found <strong>${result.found} of ${result.defects.length}</strong> planted defects.</p>
<p class="squares" role="img" aria-label="${result.found} found, ${result.missed.length} missed">${squares}</p>
<p>One AI session built Harborline and hid the defects in it. Another session of the same model wrote the robot with the specification and the running system to explore, without seeing the code or the list of defects. It ran several times while being built; the last two full runs gave the same findings, and the last one is kept unchanged.</p>
<div class="two">
<div><h3>The ${result.missed.length} it missed</h3><ul class="misses">${misses}</ul></div>
<div><h3>${count(unplanted.length, "real problem")} nobody planted</h3><ul class="extras">${extras}</ul>
<p>All four also show up in a build with the planted defects removed. On that build the robot raised no false alarm. It did raise one question about the specification, marked for review.</p>
<h3>Do not read too much into it</h3>
<p>The system is fictional and made with AI. Robot and system come from the same model, so they may share blind spots and habits. Planted defects do not show how it would do on a real system. The rule for counting a defect as found was written after the run.</p></div>
</div>
</section>
</div>
<div id="detail">
${findings.map(detail).join("\n")}
</div>
</main>
<footer><p>Built from one run of ${count(run.checks.length, "rule check")} and ${run.screens.length} screens, ${(run.durationMs / 1000).toFixed(0)} seconds. Demo data only.</p></footer>
</body>
</html>
`;
}

function main(): void {
  const latest = "results/harborline/run.json";
  const blindFile = "results-blind/run.json";
  const { values } = parseArgs({ options: { run: { type: "string", default: existsSync(latest) ? latest : blindFile }, out: { type: "string", default: "site" } } });
  const read = (file: string) => JSON.parse(readFileSync(file, "utf8")) as Run;
  const run = read(values.run!);
  const out = values.out!;
  const here = "scripts/panel";

  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, "index.html"), buildPage(run, read(blindFile)));
  for (const file of ["style.css", "app.js"]) copyFileSync(path.join(here, file), path.join(out, file));
  cpSync(path.join(here, "fonts"), path.join(out, "fonts"), { recursive: true });
  copyFileSync("docs/assets/alfredo-icon.png", path.join(out, "alfredo.png"));
  for (const shot of new Set(run.findings.flatMap((f) => f.evidence.map((e) => e.screenshot).filter((s): s is string => !!s)))) {
    const from = path.join(path.dirname(values.run!), shot);
    if (!existsSync(from)) continue;
    mkdirSync(path.join(out, path.dirname(shot)), { recursive: true });
    copyFileSync(from, path.join(out, shot));
  }
  console.log(`Dashboard from ${values.run} in ${path.resolve(out, "index.html")}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
