/** Comparison between environments, the release decision, and the run file. */
import type { Classification } from "./check.js";
import type { Finding } from "./findings.js";

export interface Comparison {
  newInStaging: string[];
  alreadyInProduction: string[];
  fixedInStaging: string[];
  developmentOnly: string[];
}

/** Compares what staging would release with what production runs today. Only confirmed behaviour counts. */
export function compare(findings: Finding[], ran: string[]): Comparison {
  const result: Comparison = { newInStaging: [], alreadyInProduction: [], fixedInStaging: [], developmentOnly: [] };
  if (!ran.includes("staging") || !ran.includes("production")) return result;
  for (const finding of findings.filter((f) => f.classification === "defect" || f.classification === "unstable")) {
    const inProduction = finding.environments.includes("production");
    const inStaging = finding.environments.includes("staging");
    if (inStaging && inProduction) result.alreadyInProduction.push(finding.id);
    else if (inStaging) result.newInStaging.push(finding.id);
    else if (inProduction) result.fixedInStaging.push(finding.id);
    else result.developmentOnly.push(finding.id);
  }
  return result;
}

export const DECISION_RULE =
  "Release of staging: no-go when a confirmed defect in staging is new (not in production) with high or medium severity, or has high severity even if production has it too; "
  + "review when staging has any other defect, unstable, needs-review or robot-error finding, or when staging and production were not both run in full; otherwise go.";

export function decide(findings: Finding[], comparison: Comparison, ran: string[], partial: boolean): { value: "go" | "no-go" | "review"; rule: string; reasons: string[] } {
  const inStaging = findings.filter((f) => f.environments.includes("staging"));
  const line = (f: Finding) => `${f.id} ${f.severity} ${f.classification}: ${f.title}`;
  const blocking = inStaging.filter((f) => f.classification === "defect" && (f.severity === "high" || (f.severity === "medium" && comparison.newInStaging.includes(f.id))));
  if (blocking.length) return { value: "no-go", rule: DECISION_RULE, reasons: blocking.map(line) };
  const open = inStaging.map(line);
  if (!ran.includes("staging") || !ran.includes("production")) open.push("staging and production were not both run");
  if (partial) open.push("the run was filtered to part of the system");
  return { value: open.length ? "review" : "go", rule: DECISION_RULE, reasons: open };
}

export function count(classifications: Classification[]): Record<Classification, number> {
  const totals: Record<Classification, number> = { passed: 0, unstable: 0, defect: 0, "needs-review": 0, "robot-error": 0 };
  for (const c of classifications) totals[c]++;
  return totals;
}
