/** `npm run score [-- --run results/harborline/run.json]`: a run against the answer key, by eval/harborline-criterion.json. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

export interface Finding {
  id: string;
  check: string;
  classification: string;
  environments: string[];
  evidence: { environment: string; path: string; aspect?: string; expected: string; observed: string }[];
}
export interface Defect { id: string; environments: string[]; screen: string; description: string; expected: string }
export interface Criterion {
  criterion: string;
  written: string;
  kinds: [pattern: string, kind: string][];
  defects: Record<string, { screens: string[]; kind: string }>;
  unplanted: { id: string; title: string; checks: string[] }[];
}

const json = <T>(file: string): T => JSON.parse(readFileSync(file, "utf8")) as T;
export const loadKey = () => json<{ defects: Defect[] }>("eval/harborline-answer-key.json").defects;
export const loadCriterion = () => json<Criterion>("eval/harborline-criterion.json");
export const loadClean = () => json<{ findings: { id: string; check: string; classification: string }[] }>("eval/harborline-clean-run.json").findings;

export function score(findings: Finding[], key: Defect[], criterion: Criterion, clean: { id: string; check: string; classification: string }[]) {
  const confirmed = findings.filter((f) => f.classification === "defect" || f.classification === "unstable");
  const kindOf = (f: Finding, aspect = "") => criterion.kinds.find(([p]) => new RegExp(p).test(`${f.check} ${aspect}`))?.[1];

  const defects = key.map((defect) => {
    const rule = criterion.defects[defect.id];
    if (!rule) throw new Error(`no criterion for ${defect.id}`);
    const matched = confirmed.filter((f) => f.evidence.some((e) =>
      defect.environments.includes(e.environment) && kindOf(f, e.aspect) === rule.kind && rule.screens.some((s) => new RegExp(s).test(e.path))));
    return { defect, kind: rule.kind, matched: matched.map((f) => f.id), found: matched.length > 0 };
  });

  const onClean = new Set(clean.filter((f) => f.classification !== "needs-review").map((f) => f.id));
  const unplanted = criterion.unplanted.map((problem) => ({
    ...problem,
    findings: confirmed.filter((f) => onClean.has(f.id) && problem.checks.includes(f.check)).map((f) => f.id),
  }));

  const explained = new Set([...defects.flatMap((d) => d.matched), ...unplanted.flatMap((p) => p.findings)]);
  return {
    defects,
    found: defects.filter((d) => d.found).length,
    missed: defects.filter((d) => !d.found).map((d) => d.defect.id),
    unplanted,
    /** Confirmed findings that are neither a planted defect nor seen on the build without them: false alarms until proven otherwise. */
    unexplained: confirmed.filter((f) => !explained.has(f.id)).map((f) => f.id),
    needsReview: findings.filter((f) => !confirmed.includes(f)).map((f) => f.id),
    /** Problems the clean build shows that the list above does not name. */
    unlistedOnClean: clean.filter((f) => onClean.has(f.id) && !criterion.unplanted.some((p) => p.checks.includes(f.check))).map((f) => f.id),
  };
}

function main(): void {
  const { values } = parseArgs({ options: { run: { type: "string", default: "results-blind/run.json" } } });
  const run = json<{ runId: string; findings: Finding[] }>(values.run!);
  const criterion = loadCriterion();
  const result = score(run.findings, loadKey(), criterion, loadClean());

  console.log(`Run ${run.runId} (${values.run})\n\n${criterion.criterion}\n`);
  for (const d of result.defects) {
    const why = d.found ? d.matched.join(" ") : `no finding of kind "${d.kind}" on its screens`;
    console.log(`${d.found ? "found " : "MISSED"} ${d.defect.id} [${d.defect.environments.map((e) => e[0]).join("")}] ${d.defect.description}\n       ${why}`);
  }
  console.log(`\nAlso on the build without planted defects (nobody planted them):`);
  for (const p of result.unplanted) console.log(`  ${p.id} ${p.title}: ${p.findings.join(" ") || "not found by this run"}`);
  console.log(`\nFound ${result.found} of ${result.defects.length} planted defects. Missed: ${result.missed.join(", ") || "none"}.`);
  console.log(`Unplanted problems found: ${result.unplanted.filter((p) => p.findings.length).length}. Unexplained findings: ${result.unexplained.join(" ") || "none"}. needs-review: ${result.needsReview.join(" ") || "none"}.`);
  if (result.unlistedOnClean.length) console.log(`On the clean build but not listed: ${result.unlistedOnClean.join(" ")}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
